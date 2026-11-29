'use client'

import { useState } from 'react'

/**
 * The client's private "Minha agenda" link, so she can come back from any
 * device even before (or without) the confirmation e-mail.
 */
export function PersonalLink({ url, highlight }: { url: string; highlight: boolean }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {
      // Clipboard blocked (old browser / permissions): select the text instead.
      const field = document.getElementById('personal-link') as HTMLInputElement | null
      field?.select()
    }
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `Meu agendamento com a Luísa Silva Ramos (link pessoal, não compartilhe): ${url}`,
  )}`

  return (
    <section
      className={`app-card app-personal-link${highlight ? 'is-highlight' : ''}`}
      aria-labelledby="pl-title"
    >
      <h2 id="pl-title" className="app-personal-title">
        Guarde o link do seu agendamento
      </h2>
      <p className="app-personal-text">
        Com ele você vê, remarca ou cancela o seu horário de qualquer celular ou computador. É
        pessoal: não compartilhe com outras pessoas.
      </p>
      <label htmlFor="personal-link" className="sr-only">
        Seu link pessoal
      </label>
      <input
        id="personal-link"
        className="app-field"
        readOnly
        value={url}
        onFocus={(e) => e.target.select()}
      />
      <div className="app-personal-actions">
        <button type="button" className="app-btn app-btn-gold" onClick={copy}>
          {copied ? 'Link copiado!' : 'Copiar link'}
        </button>
        <a
          className="app-btn app-btn-out"
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
        >
          Enviar para mim no WhatsApp
        </a>
      </div>
      <span role="status" className="sr-only">
        {copied ? 'Link copiado' : ''}
      </span>
    </section>
  )
}
