import { useMemo, useState } from 'react'
import './App.css'

const commonProjects = [
  { label: 'Paint your house', question: 'What are the HOA rules for painting my house?' },
  { label: 'Add a gazebo', question: 'What are the HOA rules for adding a gazebo?' },
  { label: 'Add a pool', question: 'What are the HOA rules for adding a pool?' },
  { label: 'Add landscaping', question: 'What are the HOA rules for adding landscaping?' },
]

function App() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hi, I can help answer HOA questions from your uploaded governing documents. What would you like to know?',
    },
  ])
  const [question, setQuestion] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  const history = useMemo(
    () =>
      messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map(({ role, content }) => ({ role, content })),
    [messages],
  )

  async function askHoaBot(nextQuestion = question) {
    const trimmed = nextQuestion.trim()
    if (!trimmed || isLoading) return

    setError('')
    setQuestion('')
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }])
    setIsLoading(true)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, history }),
      })
      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        throw new Error(data.error || `Chat failed (${response.status})`)
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer,
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="app-shell">
      <section className="hero">
        <p className="eyebrow">HOA Chatbot</p>
        <h1>Ask questions about your HOA documents</h1>
      </section>

      <section className="chat-card" aria-label="HOA chatbot">
        <div className="messages">
          {messages.map((message, index) => (
            <article key={`${message.role}-${index}`} className={`message ${message.role}`}>
              <div className="bubble">
                <p>{message.content}</p>
                {message.sources?.length > 0 && (
                  <ul className="sources">
                    {message.sources.map((source) => (
                      <li key={source.id}>{source.title}</li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
          {isLoading && (
            <article className="message assistant">
              <div className="bubble">Searching HOA documents...</div>
            </article>
          )}
        </div>

        <section className="common-projects" aria-label="Common projects">
          <h2 className="common-projects-title">Common projects</h2>
          <div className="common-projects-grid">
            {commonProjects.map((project) => (
              <button
                key={project.label}
                type="button"
                onClick={() => askHoaBot(project.question)}
              >
                {project.label}
              </button>
            ))}
          </div>
        </section>

        <form
          className="ask-form"
          onSubmit={(event) => {
            event.preventDefault()
            askHoaBot()
          }}
        >
          <label htmlFor="question">Your question</label>
          <textarea
            id="question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                askHoaBot()
              }
            }}
            placeholder="Example: Are solar panels allowed?"
            rows={3}
          />
          <button type="submit" disabled={isLoading || !question.trim()}>
            {isLoading ? 'Thinking...' : 'Ask HOA Bot'}
          </button>
        </form>

        {error && <p className="error">{error}</p>}
      </section>
    </main>
  )
}

export default App
