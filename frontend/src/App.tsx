import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import './App.css'

type ApiState = 'checking' | 'connected' | 'disconnected'
type RequestState = 'idle' | 'loading' | 'error'
type EvidenceStatus = 'NOT_MENTIONED' | 'UNDER_EVIDENCED'
type ChatHistoryMessage = { role: 'user' | 'assistant'; content: string }

const CHAT_HISTORY_STORAGE_KEY = 'careerly.chatHistory'
const CONVERSATION_ID_STORAGE_KEY = 'careerly.conversationId'

type MatchReport = {
  matchScore: number
  scoreExplanation: string
  summary: string
  matchedSkills: Array<{ skill: string; evidence: string }>
  skillGaps: Array<{
    skill: string
    evidenceStatus: EvidenceStatus
    recommendation: string
  }>
  resumeImprovements: string[]
  careerInsights: string[]
}

type ApiError = {
  code?: string
  message?: string
}

const MAX_FILE_SIZE = 10 * 1024 * 1024
const MAX_JOB_DESCRIPTION_LENGTH = 30_000
const MAX_QUESTION_LENGTH = 4_000
const MAX_HISTORY_MESSAGE_LENGTH = 4_000
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080')
  .replace(/\/$/, '')

async function responseError(response: Response) {
  const error = await response.json().catch(() => null) as ApiError | null
  return error?.message ?? `The request failed (${response.status}). Please try again.`
}

function isSupportedResume(file: File) {
  const name = file.name.toLowerCase()
  return name.endsWith('.pdf') || name.endsWith('.docx')
}

function normalizeHistoryMessage(content: string) {
  if (content.length <= MAX_HISTORY_MESSAGE_LENGTH) {
    return content
  }
  const marker = '\n\n[Earlier response shortened for chat context.]'
  return `${content.substring(0, MAX_HISTORY_MESSAGE_LENGTH - marker.length)}${marker}`
}

function generateConversationId() {
  return typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function normalizeHistory(history: ChatHistoryMessage[]) {
  return history.slice(-8).map((message) => ({
    role: message.role,
    content: normalizeHistoryMessage(message.content),
  }))
}

function getSuggestedQuestions(report: MatchReport | null, chatHistory: ChatHistoryMessage[]): string[] {
  if (chatHistory.length > 0) {
    const recentText = chatHistory.slice(-4).map((message) => message.content).join(' ').toLowerCase()
    if (/interview|prepare|question/.test(recentText)) {
      return ['Give me role-specific interview questions', 'How should I structure STAR answers?', 'Help me prepare my introduction']
    }
    if (/skill|learn|gap|course|certification/.test(recentText)) {
      return ['Create a learning plan for these gaps', 'Which skill should I learn first?', 'How can I demonstrate that skill?']
    }
    if (/resume|bullet|summary|profile|experience/.test(recentText)) {
      return ['Rewrite another resume bullet', 'Improve my resume summary', 'Make it measurable and concise']
    }
    return ['Review my next strongest action', 'What should I emphasize?', 'Give me a focused follow-up plan']
  }

  if (!report) {
    return ['Rewrite my strongest resume bullet', 'What skills should I learn next?', 'How do I prepare for an interview?']
  }

  const gapSkill = report.skillGaps.find((gap) => gap.evidenceStatus === 'NOT_MENTIONED')?.skill
  const improvement = report.resumeImprovements[0]
  const careerInsight = report.careerInsights[0]
  return [
    gapSkill ? `How can I address my ${gapSkill} gap?` : 'Which resume section should I improve first?',
    improvement ? 'Rewrite the resume improvement into a strong bullet' : 'Rewrite my strongest resume bullet',
    careerInsight ? 'How do I pursue this career direction?' : 'How do I prepare for an interview?',
  ]
}

function App() {
  const [apiState, setApiState] = useState<ApiState>('checking')
  const [resume, setResume] = useState<File | null>(null)
  const [jobDescription, setJobDescription] = useState('')
  const [consent, setConsent] = useState(false)
  const [analysisState, setAnalysisState] = useState<RequestState>('idle')
  const [analysisError, setAnalysisError] = useState('')
  const [report, setReport] = useState<MatchReport | null>(null)
  const [question, setQuestion] = useState('')
  const [chatState, setChatState] = useState<RequestState>('idle')
  const [chatError, setChatError] = useState('')
  const [chatHistory, setChatHistory] = useState<ChatHistoryMessage[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(CHAT_HISTORY_STORAGE_KEY) ?? '[]') as unknown
      if (!Array.isArray(saved)) return []
      return saved.filter((message): message is ChatHistoryMessage =>
        typeof message === 'object'
        && message !== null
        && 'role' in message
        && (message.role === 'user' || message.role === 'assistant')
        && 'content' in message
        && typeof message.content === 'string')
        .map((message) => ({ ...message, content: normalizeHistoryMessage(message.content) }))
        .slice(-12)
    } catch {
      return []
    }
  })
  const [contextUpdateMessage, setContextUpdateMessage] = useState('')
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null)
  const [conversationId, setConversationId] = useState(() => {
    try {
      const savedConversationId = sessionStorage.getItem(CONVERSATION_ID_STORAGE_KEY)
      if (savedConversationId) return savedConversationId

      const generatedId = generateConversationId()
      sessionStorage.setItem(CONVERSATION_ID_STORAGE_KEY, generatedId)
      return generatedId
    } catch {
      return generateConversationId()
    }
  })

  useEffect(() => {
    const controller = new AbortController()

    fetch(`${apiBaseUrl}/api/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Health check returned ${response.status}`)
        }
        return response.json() as Promise<{ status: string }>
      })
      .then((health) => {
        setApiState(health.status === 'UP' ? 'connected' : 'disconnected')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }
        setApiState('disconnected')
      })

    return () => controller.abort()
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAT_HISTORY_STORAGE_KEY, JSON.stringify(chatHistory.slice(-12)))
    } catch {
      // Chat state remains available in memory if browser storage is unavailable.
    }
  }, [chatHistory])

  useEffect(() => {
    if (chatHistory.length === 0) {
      return
    }

    const confirmHistoryLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const clearHistoryAfterConfirmedUnload = () => {
      try {
        if (typeof navigator.sendBeacon === 'function') {
          navigator.sendBeacon(
            `${apiBaseUrl}/api/ai/chat/context/clear`,
            new Blob([JSON.stringify({ conversationId })], { type: 'application/json' }),
          )
        }
        sessionStorage.removeItem(CHAT_HISTORY_STORAGE_KEY)
        sessionStorage.removeItem(CONVERSATION_ID_STORAGE_KEY)
      } catch {
        // The browser session is still cleared by the reload when storage is unavailable.
      }
    }

    window.addEventListener('beforeunload', confirmHistoryLoss)
    window.addEventListener('pagehide', clearHistoryAfterConfirmedUnload)
    return () => {
      window.removeEventListener('beforeunload', confirmHistoryLoss)
      window.removeEventListener('pagehide', clearHistoryAfterConfirmedUnload)
    }
  }, [chatHistory.length, conversationId])

  useEffect(() => {
    if (typeof chatEndRef.current?.scrollIntoView === 'function') {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [chatHistory, chatState])

  async function handleNewChat() {
    if (chatState === 'loading') {
      return
    }
    if (chatHistory.length > 0
      && !window.confirm('Start a new chat? This conversation history will be cleared, but your resume and job context will be retained.')) {
      return
    }

    const newConversationId = generateConversationId()
    try {
      const response = await fetch(`${apiBaseUrl}/api/ai/chat/context/rotate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          oldConversationId: conversationId,
          newConversationId,
        }),
      })
      if (!response.ok) {
        throw new Error(await responseError(response))
      }
      const rotation = await response.json() as { rotated?: boolean }
      if (rotation.rotated !== true) {
        throw new Error('Resume and job context could not be moved. Your current conversation was preserved.')
      }

      setConversationId(newConversationId)
      try {
        sessionStorage.setItem(CONVERSATION_ID_STORAGE_KEY, newConversationId)
      } catch {
        // The new conversation remains available in memory if browser storage is unavailable.
      }
      setChatHistory([])
      setQuestion('')
      setChatError('')
      setChatState('idle')
      setContextUpdateMessage('New chat started. Resume and job context are retained.')
    } catch (error: unknown) {
      setChatError(error instanceof Error
        ? error.message
        : 'Could not start a new chat. Your current conversation was preserved.')
      setChatState('error')
    }
  }

  async function handleAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAnalysisError('')
    setReport(null)
    setContextUpdateMessage('')
    setChatError('')

    if (!resume) {
      setAnalysisError('Choose a PDF or DOCX resume to continue.')
      return
    }
    if (!isSupportedResume(resume)) {
      setAnalysisError('Resume must be a PDF or DOCX file.')
      return
    }
    if (resume.size > MAX_FILE_SIZE) {
      setAnalysisError('Resume must be 10 MB or smaller.')
      return
    }
    if (!jobDescription.trim()) {
      setAnalysisError('Enter the job description to continue.')
      return
    }
    if (jobDescription.length > MAX_JOB_DESCRIPTION_LENGTH) {
      setAnalysisError('Job description must be 30,000 characters or fewer.')
      return
    }
    if (!consent) {
      setAnalysisError('Consent is required before sending your resume to the AI provider.')
      return
    }

    const formData = new FormData()
    formData.append('resume', resume)
    formData.append('jobDescription', jobDescription.trim())
    formData.append('consentToExternalProcessing', 'true')
    formData.append('conversationId', conversationId)

    setAnalysisState('loading')
    try {
      const response = await fetch(`${apiBaseUrl}/api/analyze`, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) {
        throw new Error(await responseError(response))
      }
      setReport(await response.json() as MatchReport)
      setContextUpdateMessage(
        chatHistory.length > 0
          ? 'Resume and job context updated. Previous conversation history is preserved.'
          : 'Resume and job context added to this chat.')
      setAnalysisState('idle')
    } catch (error: unknown) {
      setAnalysisError(error instanceof Error
        ? error.message
        : 'Could not analyze the resume. Please try again.')
      setAnalysisState('error')
    }
  }

  async function handleChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setChatError('')
    const trimmedQuestion = question.trim()

    if (!trimmedQuestion) {
      setChatError('Enter a question to continue.')
      setChatState('error')
      return
    }
    if (trimmedQuestion.length > MAX_QUESTION_LENGTH) {
      setChatError('Question must be 4,000 characters or fewer.')
      setChatState('error')
      return
    }

    setChatHistory((current): ChatHistoryMessage[] => {
      const nextHistory: ChatHistoryMessage[] = [
        ...current,
        { role: 'user' as const, content: trimmedQuestion },
      ]
      return nextHistory.slice(-12)
    })
    setQuestion('')
    setChatState('loading')
    try {
      const response = await fetch(`${apiBaseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmedQuestion,
          history: normalizeHistory(chatHistory),
          conversationId,
        }),
      })
      if (!response.ok) {
        throw new Error(await responseError(response))
      }
      const result = await response.json() as { answer: string }
      setChatHistory((current): ChatHistoryMessage[] => {
        const nextHistory: ChatHistoryMessage[] = [
          ...current,
          { role: 'assistant' as const, content: result.answer },
        ]
        return nextHistory.slice(-12)
      })
      setChatState('idle')
    } catch (error: unknown) {
      setChatHistory((current) => current.slice(0, -1))
      setChatError(error instanceof Error
        ? error.message
        : 'Could not get an answer. Please try again.')
      setChatState('error')
    }
  }

  const connectionText = {
    checking: 'Checking API connection',
    connected: 'API connected',
    disconnected: 'API unavailable',
  }[apiState]
  const suggestedQuestions = getSuggestedQuestions(report, chatHistory)

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Careerly home">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>careerly</span>
        </a>
        <div className={`connection connection--${apiState}`} role="status">
          <span className="connection-dot" aria-hidden="true" />
          {connectionText}
        </div>
      </header>

      <section className="hero hero--compact" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow"><span /> YOUR NEXT CHAPTER STARTS HERE</p>
          <h1 id="hero-title">Find the role that<br />fits <span>your potential.</span></h1>
          <p className="hero-description">
            See how your experience matches a role and get practical, honest ideas
            for what to do next.
          </p>
          <div className="hero-note">
            <span className="note-icon" aria-hidden="true">✳</span>
            <p><strong>Your experience stays yours.</strong><br />Resume and job context are kept only for this browser-tab conversation and cleared when the session ends.</p>
          </div>
        </div>
        <aside className="hero-aside">
          <span className="aside-icon" aria-hidden="true">✳</span>
          <p>Thoughtful insights,<br /><span>grounded in your experience.</span></p>
        </aside>
        <span className="hero-decoration hero-decoration--one" aria-hidden="true" />
      </section>

      <section className="workspace" aria-label="Resume and job analysis">
        <div className="section-heading">
          <div>
            <p className="eyebrow">START WITH THE OPPORTUNITY</p>
            <h2>See where you stand.</h2>
          </div>
          <span className="section-step">01 <i /> 02</span>
        </div>

        <form className="analysis-form" onSubmit={handleAnalyze} noValidate>
          <div className="form-grid">
            <div className="field-group">
              <label htmlFor="resume">Your resume</label>
              <p className="field-hint">PDF or DOCX, up to 10 MB</p>
              <label className={`upload-box${resume ? ' upload-box--selected' : ''}`} htmlFor="resume">
                <span className="upload-icon" aria-hidden="true">↑</span>
                <span className="upload-copy">
                  <strong>{resume ? resume.name : 'Choose your resume'}</strong>
                  <span>{resume
                    ? `${(resume.size / 1024).toFixed(0)} KB · Select to replace`
                    : 'Select a file from your device'}
                  </span>
                </span>
                <input
                  id="resume"
                  name="resume"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => {
                    setResume(event.target.files?.[0] ?? null)
                    setAnalysisError('')
                  }}
                />
              </label>
            </div>

            <div className="field-group">
              <div className="label-row">
                <label htmlFor="job-description">Job description</label>
                <span className="field-hint">{jobDescription.length.toLocaleString()} / 30,000</span>
              </div>
              <textarea
                id="job-description"
                name="jobDescription"
                rows={8}
                maxLength={MAX_JOB_DESCRIPTION_LENGTH}
                placeholder="Paste the job description here, including the role requirements and responsibilities..."
                value={jobDescription}
                onChange={(event) => setJobDescription(event.target.value)}
                required
              />
            </div>
          </div>

          <label className="consent-row">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => {
                setConsent(event.target.checked)
                setAnalysisError('')
              }}
            />
            <span>
              I agree to send my resume and job description to the configured AI provider for this analysis.
              This may incur provider charges.
            </span>
          </label>

          {analysisError && <p className="form-error" role="alert">{analysisError}</p>}

          <div className="form-actions">
            <span className="privacy-hint">Resume context lasts only for this conversation session.</span>
            <button className="primary-button" type="submit" disabled={analysisState === 'loading'}>
              {analysisState === 'loading' ? 'Analyzing your match…' : 'Analyze my match'}
              {analysisState !== 'loading' && <span aria-hidden="true">↗</span>}
            </button>
          </div>
        </form>
      </section>

      {report && <MatchResults report={report} />}

      <section className="chat-section" aria-labelledby="chat-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">A LITTLE EXTRA GUIDANCE</p>
            <h2 id="chat-title">Ask a career question.</h2>
          </div>
          <div className="chat-heading-actions">
            <span className="chat-badge">AI ASSISTANT</span>
            <button
              className="new-chat-button"
              type="button"
              onClick={handleNewChat}
              disabled={chatState === 'loading'}
            >
              + New chat
            </button>
          </div>
        </div>
        <div className="chat-panel">
          <div className="chat-transcript" role="log" aria-live="polite" aria-label="Careerly conversation">
            {contextUpdateMessage && (
              <div className="chat-context-update" role="status">{contextUpdateMessage}</div>
            )}
            {chatHistory.length === 0 && chatState !== 'loading' && (
              <div className="chat-empty-state">
                <div className="chat-empty-icon" aria-hidden="true">C</div>
                <div>
                  <strong>Career guidance, in conversation</strong>
                  <p>Ask about resume improvements, interview preparation, skill gaps, or your next career step.</p>
                </div>
              </div>
            )}
            {chatHistory.map((message, index) => (
              <div
                className={`chat-message chat-message--${message.role}`}
                key={`${message.role}-${index}-${message.content.slice(0, 20)}`}
              >
                <span className="chat-avatar" aria-hidden="true">
                  {message.role === 'assistant' ? 'C' : 'You'}
                </span>
                <div className="chat-bubble">
                  {message.role === 'assistant' && <strong className="chat-author">Careerly</strong>}
                  {message.role === 'assistant'
                    ? <ChatMessageContent content={message.content} />
                    : <p>{message.content}</p>}
                </div>
              </div>
            ))}
            {chatState === 'loading' && (
              <div className="chat-message chat-message--assistant">
                <span className="chat-avatar" aria-hidden="true">C</span>
                <div className="chat-bubble chat-bubble--typing">
                  <strong className="chat-author">Careerly</strong>
                  <span className="typing-dots" aria-label="Careerly is thinking">
                    <i /><i /><i />
                  </span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="chat-suggestions" aria-label="Suggested questions">
            {suggestedQuestions.map((suggestion) => (
              <button
                type="button"
                key={suggestion}
                disabled={chatState === 'loading'}
                onClick={() => {
                  setQuestion(suggestion)
                  chatInputRef.current?.focus()
                }}
              >
                {suggestion}
              </button>
            ))}
          </div>

          <form className="chat-composer" onSubmit={handleChat} noValidate>
            <label className="sr-only" htmlFor="career-question">What would you like help with?</label>
            <textarea
              ref={chatInputRef}
              id="career-question"
              name="question"
              rows={1}
              maxLength={MAX_QUESTION_LENGTH}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder="Ask Careerly anything about your career..."
            />
            <button className="chat-send-button" type="submit" disabled={chatState === 'loading'} aria-label={chatState === 'loading' ? 'Careerly is responding' : 'Send message'}>
              <span aria-hidden="true">↑</span>
            </button>
          </form>
          <span className="chat-provider-note">AI can make mistakes. Review important career advice carefully.</span>
          {chatError && <p className="form-error" role="alert">{chatError}</p>}
        </div>
      </section>

      <footer className="page-footer">
        <span className="brand brand--footer"><span className="brand-mark" aria-hidden="true">C</span> careerly</span>
        <span>Your experience is yours. We'll help you make the most of it.</span>
      </footer>
    </main>
  )
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, index) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    return <span key={index}>{part}</span>
  })
}

function ChatMessageContent({ content }: { content: string }) {
  const lines = content.replace(/\r/g, '').split('\n')
  const elements: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index].trim()
    if (!line) {
      index += 1
      continue
    }

    if (line.startsWith('### ')) {
      elements.push(<h4 key={index}>{renderInlineMarkdown(line.slice(4))}</h4>)
      index += 1
      continue
    }
    if (line.startsWith('## ')) {
      elements.push(<h3 key={index}>{renderInlineMarkdown(line.slice(3))}</h3>)
      index += 1
      continue
    }
    if (/^\|.*\|$/.test(line) && index + 1 < lines.length && /^\|(?:\s*:?-+:?\s*\|)+$/.test(lines[index + 1].trim())) {
      const headerCells = line.slice(1, -1).split('|').map((cell) => cell.trim())
      const bodyRows: string[][] = []
      index += 2
      while (index < lines.length && /^\|.*\|$/.test(lines[index].trim())) {
        bodyRows.push(lines[index].trim().slice(1, -1).split('|').map((cell) => cell.trim()))
        index += 1
      }
      elements.push(
        <div className="chat-table-wrap" key={`table-${index}`}>
          <table className="chat-table">
            <thead><tr>{headerCells.map((cell, cellIndex) => <th key={cellIndex}>{renderInlineMarkdown(cell)}</th>)}</tr></thead>
            <tbody>{bodyRows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{renderInlineMarkdown(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      const items: ReactNode[] = []
      while (index < lines.length && /^[-*]\s+/.test(lines[index].trim())) {
        items.push(<li key={index}>{renderInlineMarkdown(lines[index].trim().replace(/^[-*]\s+/, ''))}</li>)
        index += 1
      }
      elements.push(<ul key={`list-${index}`}>{items}</ul>)
      continue
    }
    if (/^\d+[.)]\s+/.test(line)) {
      const items: ReactNode[] = []
      while (index < lines.length && /^\d+[.)]\s+/.test(lines[index].trim())) {
        items.push(<li key={index}>{renderInlineMarkdown(lines[index].trim().replace(/^\d+[.)]\s+/, ''))}</li>)
        index += 1
      }
      elements.push(<ol key={`ordered-${index}`}>{items}</ol>)
      continue
    }

    const paragraphLines = [line]
    index += 1
    while (index < lines.length) {
      const next = lines[index].trim()
      if (!next || /^[-*]\s+/.test(next) || /^\d+[.)]\s+/.test(next) || /^#{2,3}\s/.test(next) || /^\|.*\|$/.test(next)) {
        break
      }
      paragraphLines.push(next)
      index += 1
    }
    elements.push(<p key={`paragraph-${index}`}>{renderInlineMarkdown(paragraphLines.join(' '))}</p>)
  }

  return <div className="chat-formatted-content">{elements}</div>
}

function MatchResults({ report }: { report: MatchReport }) {
  const matchLabel = report.matchScore >= 75
    ? 'Strong alignment'
    : report.matchScore >= 50
      ? 'Some alignment'
      : 'Room to grow'

  return (
    <section className="results-section" aria-labelledby="results-title" aria-live="polite">
      <div className="section-heading">
        <div>
          <p className="eyebrow">YOUR MATCH SNAPSHOT</p>
          <h2 id="results-title">A clearer picture.</h2>
        </div>
        <span className="result-label">{matchLabel}</span>
      </div>

      <div className="results-summary">
        <div
          className="score-ring score-ring--result"
          role="img"
          aria-label={`Match score: ${report.matchScore} percent`}
          style={{ '--score': `${report.matchScore}%` } as CSSProperties}
        >
          <span>{report.matchScore}<small>%</small></span>
        </div>
        <div>
          <h3>{report.summary}</h3>
          <p>{report.scoreExplanation}</p>
        </div>
      </div>

      <div className="result-grid">
        <ResultList title="Skills you can demonstrate" emptyText="No matched skills were identified." items={report.matchedSkills}>
          {(item) => (
            <li key={item.skill}>
              <strong>{item.skill}</strong>
              <p>{item.evidence}</p>
            </li>
          )}
        </ResultList>
        <ResultList title="Skills to explore" emptyText="No skill gaps were identified." items={report.skillGaps}>
          {(item) => (
            <li key={item.skill}>
              <div className="gap-title">
                <strong>{item.skill}</strong>
                <span className={`evidence-tag evidence-tag--${item.evidenceStatus.toLowerCase()}`}>
                  {item.evidenceStatus === 'NOT_MENTIONED' ? 'Not mentioned' : 'Needs more evidence'}
                </span>
              </div>
              <p>{item.recommendation}</p>
            </li>
          )}
        </ResultList>
        <ResultList title="Resume improvements" emptyText="No resume improvements were suggested." items={report.resumeImprovements}>
          {(item, index) => <li key={`${index}-${item}`}><p>{item}</p></li>}
        </ResultList>
        <ResultList title="Career insights" emptyText="No career insights were suggested." items={report.careerInsights}>
          {(item, index) => <li key={`${index}-${item}`}><p>{item}</p></li>}
        </ResultList>
      </div>
      <p className="results-disclaimer">
        This AI-generated assessment is guidance, not a hiring decision. Verify suggestions against your real experience.
      </p>
    </section>
  )
}

function ResultList<T>({
  title,
  emptyText,
  items,
  children,
}: {
  title: string
  emptyText: string
  items: T[]
  children: (item: T, index: number) => ReactNode
}) {
  return (
    <section className="result-card">
      <h3>{title}</h3>
      {items.length > 0
        ? <ul>{items.map(children)}</ul>
        : <p className="empty-result">{emptyText}</p>}
    </section>
  )
}

export default App
