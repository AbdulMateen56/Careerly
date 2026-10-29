import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import './App.css'

type ApiState = 'checking' | 'connected' | 'disconnected'
type RequestState = 'idle' | 'loading' | 'error'
type EvidenceStatus = 'NOT_MENTIONED' | 'UNDER_EVIDENCED'
type ChatHistoryMessage = { role: 'user' | 'assistant'; content: string }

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
  const [answer, setAnswer] = useState('')
  const [chatHistory, setChatHistory] = useState<ChatHistoryMessage[]>([])
  const [conversationId] = useState(() => {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID()
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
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

  async function handleAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAnalysisError('')
    setReport(null)
    setChatHistory([])
    setAnswer('')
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
    setAnswer('')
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

    setChatState('loading')
    try {
      const response = await fetch(`${apiBaseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmedQuestion,
          history: chatHistory.slice(-12),
          conversationId,
        }),
      })
      if (!response.ok) {
        throw new Error(await responseError(response))
      }
      const result = await response.json() as { answer: string }
      setAnswer(result.answer)
      setChatHistory((current): ChatHistoryMessage[] => {
        const nextHistory: ChatHistoryMessage[] = [
          ...current,
          { role: 'user', content: trimmedQuestion },
          { role: 'assistant', content: result.answer },
        ]
        return nextHistory.slice(-12)
      })
      setChatState('idle')
    } catch (error: unknown) {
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
            <p><strong>Your experience stays yours.</strong><br />Resume and job context are held temporarily for chat, then expire after 30 minutes.</p>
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
            <span className="privacy-hint">Resume context is temporary and expires after 30 minutes.</span>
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
          <span className="chat-badge">AI ASSISTANT</span>
        </div>
        <form className="chat-form" onSubmit={handleChat} noValidate>
          <label htmlFor="career-question">What would you like help with?</label>
          <div className="chat-input-row">
            <input
              id="career-question"
              name="question"
              type="text"
              maxLength={MAX_QUESTION_LENGTH}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="e.g. How can I prepare for a Java interview?"
            />
            <button className="secondary-button" type="submit" disabled={chatState === 'loading'}>
              {chatState === 'loading' ? 'Thinking…' : 'Ask'}
              {chatState !== 'loading' && <span aria-hidden="true">↗</span>}
            </button>
          </div>
          <span className="field-hint">Questions are sent to your configured AI provider and may incur charges.</span>
          {chatError && <p className="form-error" role="alert">{chatError}</p>}
          {answer && (
            <div className="chat-answer" aria-live="polite">
              <strong>Careerly says</strong>
              <p>{answer}</p>
            </div>
          )}
        </form>
      </section>

      <footer className="page-footer">
        <span className="brand brand--footer"><span className="brand-mark" aria-hidden="true">C</span> careerly</span>
        <span>Your experience is yours. We'll help you make the most of it.</span>
      </footer>
    </main>
  )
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
