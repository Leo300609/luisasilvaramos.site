import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import {
  chooseFirstSlot,
  chooseServiceAndPlace,
  emailsTo,
  fillData,
  linkIn,
  type SavedEmail,
} from './booking-helpers'

// Needs a database with services and the base location (see CI "build-e2e").
test.skip(process.env.BOOKING_E2E !== '1', 'set BOOKING_E2E=1 with a database to run')
test.describe.configure({ mode: 'serial' })

test('agendamento completo: 5 passos → Minha agenda → .ics → cancelar', async ({
  page,
  browser,
}) => {
  await chooseServiceAndPlace(page)
  const time = await chooseFirstSlot(page, 4)
  const who = await fillData(page)

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Revise e')
  await expect(page.getByText(who.email)).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Confirmar agendamento' })
  await expect(confirm).toBeDisabled()
  await page.getByLabel(/Li e aceito a política de cancelamento/).check()
  await confirm.click()

  await expect(page).toHaveURL(/\/agendar\/minha-agenda\?novo=1$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido recebido!')
  await expect(page.locator('.app-status')).toHaveText('Aguardando confirmação')
  await expect(page.getByText(/#LSR-\d{4}/)).toBeVisible()
  await expect(page.locator('.app-big-time')).toHaveText(time)

  // The personal link is shown right away (no e-mail needed) and opens on another device.
  await expect(
    page.getByRole('heading', { name: 'Guarde o link do seu agendamento' }),
  ).toBeVisible()
  const personal = await page.getByLabel('Seu link pessoal').inputValue()
  expect(personal).toMatch(/\/a\/[A-Za-z0-9_-]{43}$/)
  const otherDevice = await (await browser.newContext()).newPage()
  await otherDevice.goto(new URL(personal).pathname)
  await expect(otherDevice.locator('.app-big-time')).toHaveText(time)

  const ics = await page.request.get('/api/agendamento/minha/ics')
  expect(ics.headers()['content-type']).toContain('text/calendar')
  expect(await ics.text()).toContain('BEGIN:VEVENT')

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])

  await page.getByRole('button', { name: 'Cancelar agendamento' }).click()
  await page.getByRole('button', { name: 'Sim, cancelar' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agendamento cancelado')
})

test('duas clientes no mesmo horário: a segunda vê "acabou de ser reservado" e mantém os dados', async ({
  browser,
}, info) => {
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()
  // An empty working day, one per project, so the second client still has other times left
  // (a 2h make-up leaves only a few slots per day).
  for (const page of [a, b]) {
    await chooseServiceAndPlace(page)
    await chooseFirstSlot(page, info.project.name === 'desktop' ? 2 : 7)
  }
  const whoA = await fillData(a)
  const whoB = await fillData(b)
  await a.getByLabel(/Li e aceito/).check()
  await b.getByLabel(/Li e aceito/).check()

  await a.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect(a).toHaveURL(/minha-agenda/)

  await b.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect(b.locator('.app-notice[role="alert"]')).toContainText(
    'Esse horário acabou de ser reservado',
  )
  await expect(b.getByRole('heading', { level: 1 })).toContainText('Data e')
  // Data preserved: pick another slot and the form still has her name.
  await b
    .getByRole('radiogroup', { name: 'Horários disponíveis' })
    .getByRole('radio')
    .first()
    .click()
  await b.getByRole('button', { name: 'Continuar' }).click()
  await expect(b.getByLabel('Nome completo')).toHaveValue(whoB.name)
  expect(whoA.name).not.toBe(whoB.name)
})

test('erros: CEP não encontrado, fora da região e validação dos dados', async ({ page }) => {
  await chooseServiceAndPlace(page, '99999-999')
  await expect(page.locator('.app-notice[role="alert"]')).toContainText('Não encontramos esse CEP')
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()

  await page.getByLabel('CEP').fill('88888-888')
  await page.getByRole('button', { name: 'Confirmar endereço' }).click()
  await expect(page.locator('.app-notice[role="alert"]')).toContainText('fora da região')

  await page.getByLabel('CEP').fill('01310-100')
  await page.getByRole('button', { name: 'Confirmar endereço' }).click()
  await chooseFirstSlot(page)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByLabel('Nome completo')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByLabel('Nome completo')).toBeFocused()
  await expect(page.getByText('Informe um WhatsApp válido com DDD.')).toBeVisible()
  await expect(page.getByText('Informe um e-mail válido, como nome@email.com.')).toBeVisible()
  await expect(page.getByText('Escolha o seu tipo de pele')).toBeVisible()
  await expect(page.getByText('Conte pra gente se você tem alguma alergia.')).toBeVisible()

  await page.getByRole('radio', { name: 'sim', exact: true }).check()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByText('Conte quais são as suas alergias.')).toBeVisible()
  await page.getByLabel('Quais são?').fill('látex')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(
    page.getByText('Para registrar essas informações, marque a autorização acima.'),
  ).toBeVisible()
})

test('serviço pré-selecionado pelo card do site e acessibilidade do passo 1', async ({ page }) => {
  // Measure contrast on the final colours, not mid entrance animation.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/agendar?servico=noiva')
  await expect(page.getByRole('radio', { name: /^Noiva/ })).toHaveAttribute('aria-checked', 'true')
  // Noiva has priced options: nothing continues until one is chosen.
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  await page.getByLabel(/O grande dia/).check()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
})

test('ocasiões com "quem é você" e a noiva no grande dia (dia inteiro reservado)', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/agendar')
  await page.getByRole('radio', { name: /^Eventos e Festas/ }).click()
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  await page.getByLabel('Formatura', { exact: true }).check()
  await expect(page.getByText('Marcante e fotogênica para comemorar')).toBeVisible()
  await expect(page.getByLabel(/teste prévio/)).toBeVisible()
  await page.getByLabel('Casamento', { exact: true }).check()
  // The trial is optional in every tab; the first one is free.
  await expect(page.getByLabel(/teste prévio/)).toBeVisible()
  await expect(page.getByText(/O primeiro teste prévio é gratuito/)).toBeVisible()
  await page.getByLabel('madrinha').check()
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
  await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled()

  // Noiva, o grande dia: one "slot" for the whole day.
  await page.getByRole('radio', { name: /^Noiva/ }).click()
  await page.getByLabel(/O grande dia/).check()
  await page.getByLabel(/teste prévio/).check()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByText('Passo 2 de 5 · Noiva · O grande dia')).toBeVisible()
  await page.getByLabel('Horário de início do evento').fill('17:00')
  await page.getByLabel('Quanto tempo dura o evento').selectOption('mais_6h')
  await page.getByLabel('CEP').fill('01310-100')
  await page.getByLabel('Número', { exact: true }).fill('100')
  await page.getByRole('button', { name: 'Confirmar endereço' }).click()
  const slot = await chooseFirstSlot(page, info.project.name === 'desktop' ? 30 : 34)
  expect(slot).toBe('Dia i')
  await fillData(page)
  await expect(page.getByText(/dia inteiro reservado pra você/)).toBeVisible()
  await expect(page.getByText('Sim, a Luísa combina com você pelo WhatsApp')).toBeVisible()
  await page.getByLabel(/Li e aceito a política de cancelamento/).check()
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect(page).toHaveURL(/minha-agenda\?novo=1$/)
  await expect(page.locator('.app-big-time')).toHaveText('Dia inteiro')
  await expect(page.locator('.app-eyebrow', { hasText: 'Noiva · O grande dia' })).toBeVisible()
})

test('Minha agenda sem link mostra a orientação, e link inválido também', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/agendar/minha-agenda')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agendamento não encontrado')
  await page.goto('/a/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
  await expect(page).toHaveURL(/link=invalido/)
  await expect(page.getByText(/link expirou/)).toBeVisible()
})

test('e-mails: o link da confirmação abre em outro aparelho e "Perdi o link" envia outro', async ({
  page,
  browser,
}) => {
  await chooseServiceAndPlace(page)
  const time = await chooseFirstSlot(page, 5)
  const who = await fillData(page)
  await page.getByLabel(/Li e aceito a política de cancelamento/).check()
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click()
  await expect(page).toHaveURL(/minha-agenda\?novo=1$/)

  // Sent right after the response (after()): poll until it lands.
  let received: SavedEmail[] = []
  await expect
    .poll(async () => (received = await emailsTo(who.email, /^Recebemos seu pedido/)).length)
    .toBe(1)
  expect(received[0]!.text).toContain(time)

  // Another device, no cookie: the e-mailed link opens the booking.
  const other = await (await browser.newContext()).newPage()
  await other.goto(linkIn(received[0]!))
  await expect(other).toHaveURL(/\/agendar\/minha-agenda$/)
  await expect(other.locator('.app-big-time')).toHaveText(time)

  // A third device asks for the link again; the answer never reveals whether the address exists.
  const third = await (await browser.newContext()).newPage()
  await third.goto('/agendar/minha-agenda')
  await third.getByLabel(/Perdeu o link/).fill(who.email)
  await third.getByRole('button', { name: 'Reenviar link' }).click()
  await expect(third.getByRole('status')).toContainText('Se esse e-mail tiver um agendamento')
  const results = await new AxeBuilder({ page: third })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
  await expect
    .poll(async () => (received = await emailsTo(who.email, /Minha agenda/)).length)
    .toBe(1)
  await third.goto(linkIn(received[0]!))
  await expect(third.locator('.app-big-time')).toHaveText(time)

  // Free the slot for the other tests.
  await third.getByRole('button', { name: 'Cancelar agendamento' }).click()
  await third.getByRole('button', { name: 'Sim, cancelar' }).click()
  await expect(third.getByRole('heading', { level: 1 })).toHaveText('Agendamento cancelado')
})

test('APIs recusam requisições de outra origem (CSRF)', async ({ request }) => {
  const r = await request.post('/api/agendamento', {
    data: {},
    headers: { origin: 'https://site-malicioso.example' },
  })
  expect(r.status()).toBe(403)
})
