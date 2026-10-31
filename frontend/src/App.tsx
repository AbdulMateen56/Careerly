import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom'
import './App.css'

type ApiState = 'checking' | 'connected' | 'disconnected'
type RequestState = 'idle' | 'loading' | 'error'
type EvidenceStatus = 'NOT_MENTIONED' | 'UNDER_EVIDENCED'
type ChatHistoryMessage = { role: 'user' | 'assistant'; content: string }
type AuthUser = { authenticated: boolean; id?: string; email?: string; displayName?: string }
type ResumeVaultItem = {
  id: string
  title: string
  originalFileName: string
  resumeText: string
  defaultResume: boolean
  createdAt: string
  updatedAt: string
}
type SavedAnalysis = {
  id: string
  title: string
  jobDescription: string
  matchScore: number
  createdAt: string
  resumeFileName?: string
  chatHistoryJson?: string
  report: MatchReport
}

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
  detail?: string
  error?: string
}

const MAX_FILE_SIZE = 10 * 1024 * 1024
const MAX_JOB_DESCRIPTION_LENGTH = 30_000
const MAX_QUESTION_LENGTH = 4_000
const MAX_HISTORY_MESSAGE_LENGTH = 4_000
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080')
  .replace(/\/$/, '')

async function responseError(response: Response) {
  const error = await response.json().catch(() => null) as ApiError | null
  if (response.status === 401) {
    return error?.detail ?? error?.message ?? 'Email or password is incorrect.'
  }
  if (response.status === 409) {
    return error?.detail ?? error?.message ?? 'An account already exists with this email. Sign in or use another email.'
  }
  return error?.detail ?? error?.message ?? `The request failed (${response.status}). Please try again.`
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

function CareerlyApp() {
  const navigate = useNavigate()
  const location = useLocation()
  const [apiState, setApiState] = useState<ApiState>('checking')
  const [resume, setResume] = useState<File | null>(null)
  const [resumeVault, setResumeVault] = useState<ResumeVaultItem[]>([])
  const [selectedResumeId, setSelectedResumeId] = useState('')
  const [restoredResumeName, setRestoredResumeName] = useState('')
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
  const [authUser, setAuthUser] = useState<AuthUser>({ authenticated: false })
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(null)
  const [authEmail, setAuthEmail] = useState('')
  const [authDisplayName, setAuthDisplayName] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [authForgotMode, setAuthForgotMode] = useState(false)
  const [passwordResetToken, setPasswordResetToken] = useState('')
  const [authSuccess, setAuthSuccess] = useState('')
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysis[]>([])
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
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

    fetch(`${apiBaseUrl}/api/health`, { signal: controller.signal, credentials: 'include' })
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

  const refreshSavedAnalyses = useCallback(async () => {
    const response = await fetch(`${apiBaseUrl}/api/analyses`, { credentials: 'include' })
    if (response.ok) {
      setSavedAnalyses(await response.json() as SavedAnalysis[])
    }
  }, [])

  const refreshResumeVault = useCallback(async () => {
    const response = await fetch(`${apiBaseUrl}/api/resumes`, { credentials: 'include' })
    if (response.ok) {
      const items = await response.json() as ResumeVaultItem[]
      setResumeVault(items)
      const defaultItem = items.find((item) => item.defaultResume)
      setSelectedResumeId((current) => current || defaultItem?.id || '')
    } else {
      setResumeVault([])
    }
  }, [])

  const refreshAuth = useCallback(async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/me`, { credentials: 'include' })
      if (!response.ok) {
        setAuthUser({ authenticated: false })
        return
      }
      const user = await response.json() as AuthUser
      setAuthUser(user)
      if (user.authenticated) {
        await Promise.all([refreshSavedAnalyses(), refreshResumeVault()])
      } else {
        setSavedAnalyses([])
        setResumeVault([])
        setSelectedResumeId('')
      }
    } catch {
      setAuthUser({ authenticated: false })
      setSavedAnalyses([])
      setResumeVault([])
    }
  }, [refreshSavedAnalyses, refreshResumeVault])

  useEffect(() => {
    void refreshAuth()
  }, [refreshAuth])

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('resetToken')?.trim()
    if (token) {
      setPasswordResetToken(token)
      setAuthMode('login')
    }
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

  const scrollChatToLatest = () => {
    window.requestAnimationFrame(() => {
      if (typeof chatEndRef.current?.scrollIntoView === 'function') {
        chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    })
  }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthError('')
    setAuthSuccess('')
    setAuthLoading(true)
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/password/forgot`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const result = await response.json() as { message: string }
      setAuthSuccess(result.message)
    } catch (error: unknown) {
      setAuthError(error instanceof Error ? error.message : 'Could not request a reset link.')
    } finally {
      setAuthLoading(false)
    }
  }

  async function handlePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthError('')
    setAuthSuccess('')
    setAuthLoading(true)
    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/password/reset`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: passwordResetToken, password: authPassword }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const result = await response.json() as { message: string }
      setAuthSuccess(result.message)
      setPasswordResetToken('')
      setAuthPassword('')
      const url = new URL(window.location.href)
      url.searchParams.delete('resetToken')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    } catch (error: unknown) {
      setAuthError(error instanceof Error ? error.message : 'Could not reset the password.')
    } finally {
      setAuthLoading(false)
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthError('')
    setAuthLoading(true)
    try {
      const endpoint = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login'
      const body = authMode === 'signup'
        ? { email: authEmail, displayName: authDisplayName, password: authPassword }
        : { email: authEmail, password: authPassword }
      const response = await fetch(`${apiBaseUrl}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        throw new Error(await responseError(response))
      }
      const user = await response.json() as AuthUser
      setAuthUser(user)
      setAuthMode(null)
      setAuthPassword('')
      await refreshSavedAnalyses()
      navigate('/dashboard')
    } catch (error: unknown) {
      setAuthError(error instanceof Error ? error.message : 'Authentication failed. Please try again.')
    } finally {
      setAuthLoading(false)
    }
  }

  async function handleLogout() {
    await fetch(`${apiBaseUrl}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined)
    setAuthUser({ authenticated: false })
    setSavedAnalyses([])
    setAccountMenuOpen(false)
    navigate('/')
  }

  async function handleSaveAnalysis() {
    if (!authUser.authenticated) {
      setAuthMode('login')
      return
    }
    if (!report) return

    const defaultTitle = jobDescription.trim().split(/\s+/).slice(0, 6).join(' ')
    const title = window.prompt('Name this saved analysis', defaultTitle || 'Resume match analysis')?.trim()
    if (!title) return

    try {
      const response = await fetch(`${apiBaseUrl}/api/analyses`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          jobDescription: jobDescription.trim(),
          resumeFileName: resume?.name ?? restoredResumeName ?? undefined,
          conversationId,
          chatHistory: chatHistory.map((message) => ({ role: message.role, content: message.content })),
          report,
        }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      await refreshSavedAnalyses()
      navigate('/dashboard')
    } catch (error: unknown) {
      setChatError(error instanceof Error ? error.message : 'Could not save this analysis.')
    }
  }

  async function handleRestoreSavedAnalysis(saved: SavedAnalysis) {
    const newConversationId = generateConversationId()
    try {
      const response = await fetch(`${apiBaseUrl}/api/analyses/${encodeURIComponent(saved.id)}/restore`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: newConversationId }),
      })
      if (!response.ok) throw new Error(await responseError(response))
      const restored = await response.json() as SavedAnalysis
      let restoredHistory: ChatHistoryMessage[] = []
      try {
        const parsed = JSON.parse(restored.chatHistoryJson ?? '[]') as unknown
        if (Array.isArray(parsed)) {
          restoredHistory = parsed.filter((message): message is ChatHistoryMessage =>
            typeof message === 'object' && message !== null
            && 'role' in message && (message.role === 'user' || message.role === 'assistant')
            && 'content' in message && typeof message.content === 'string')
            .map((message) => ({ role: message.role, content: normalizeHistoryMessage(message.content) }))
            .slice(-12)
        }
      } catch {
        restoredHistory = []
      }

      setReport(restored.report)
      setJobDescription(restored.jobDescription)
      setConversationId(newConversationId)
      try {
        sessionStorage.setItem(CONVERSATION_ID_STORAGE_KEY, newConversationId)
        sessionStorage.setItem(CHAT_HISTORY_STORAGE_KEY, JSON.stringify(restoredHistory.slice(-12)))
      } catch {
        // Restored state remains available in memory if session storage is unavailable.
      }
      setChatHistory(restoredHistory)
      setRestoredResumeName(restored.resumeFileName ?? 'Saved resume context')
      setResume(null)
      setConsent(true)
      setContextUpdateMessage('Saved analysis restored, including resume and job context.')
      navigate('/analyze')
      window.requestAnimationFrame(() => {
        document.querySelector('.workspace')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    } catch (error: unknown) {
      setChatError(error instanceof Error ? error.message : 'Could not restore this analysis.')
    }
  }

  async function handleDeleteSavedAnalysis(id: string) {
    const response = await fetch(`${apiBaseUrl}/api/analyses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (response.ok) {
      await refreshSavedAnalyses()
    }
  }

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
        credentials: 'include',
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

    if (!resume && !selectedResumeId) {
      setAnalysisError('Choose a PDF or DOCX resume or select a saved resume to continue.')
      return
    }
    if (resume && !isSupportedResume(resume)) {
      setAnalysisError('Resume must be a PDF or DOCX file.')
      return
    }
    if (resume && resume.size > MAX_FILE_SIZE) {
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
    if (resume) {
      formData.append('resume', resume)
    } else if (selectedResumeId) {
      formData.append('resumeId', selectedResumeId)
    }
    formData.append('jobDescription', jobDescription.trim())
    formData.append('consentToExternalProcessing', 'true')
    formData.append('conversationId', conversationId)

    setAnalysisState('loading')
    try {
      const response = await fetch(`${apiBaseUrl}/api/analyze`, {
        method: 'POST',
        credentials: 'include',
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
    scrollChatToLatest()
    try {
      const response = await fetch(`${apiBaseUrl}/api/ai/chat`, {
        method: 'POST',
        credentials: 'include',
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
      scrollChatToLatest()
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
  const sortedSavedAnalyses = [...savedAnalyses].sort((a, b) =>
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  const averageMatchScore = savedAnalyses.length === 0
    ? 0
    : Math.round(savedAnalyses.reduce((total, saved) => total + (saved.matchScore ?? saved.report?.matchScore ?? 0), 0) / savedAnalyses.length)
  const gapCounts = new Map<string, number>()
  savedAnalyses.forEach((saved) => {
    saved.report?.skillGaps?.forEach((gap) => {
      if (gap.evidenceStatus === 'NOT_MENTIONED') {
        gapCounts.set(gap.skill, (gapCounts.get(gap.skill) ?? 0) + 1)
      }
    })
  })
  const skillPriorities = [...gapCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
  const protectedWorkspacePath = ['/dashboard', '/analyses', '/coach', '/settings', '/resumes'].some((path) =>
    location.pathname === path || location.pathname.startsWith('/analyses/'))
  if (protectedWorkspacePath && !authUser.authenticated) {
    return <Navigate to="/" replace />
  }
  if (authUser.authenticated && location.pathname === '/') {
    return <Navigate to="/dashboard" replace />
  }
  if (location.pathname === '/dashboard' && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <DashboardPage
          authUser={authUser}
          savedAnalyses={sortedSavedAnalyses}
          averageMatchScore={averageMatchScore}
          skillPriorities={skillPriorities}
          onRestore={handleRestoreSavedAnalysis}
        />
      </WorkspaceShell>
    )
  }
  if (location.pathname === '/analyses' && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <AnalysesPage
          savedAnalyses={savedAnalyses}
          onRestore={handleRestoreSavedAnalysis}
          onDelete={handleDeleteSavedAnalysis}
        />
      </WorkspaceShell>
    )
  }
  if (location.pathname.startsWith('/analyses/') && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <AnalysisDetailsPage
          onRestore={handleRestoreSavedAnalysis}
        />
      </WorkspaceShell>
    )
  }
  if (location.pathname === '/resumes' && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <ResumeVaultPage items={resumeVault} onChanged={() => void refreshResumeVault()} />
      </WorkspaceShell>
    )
  }
  if (location.pathname === '/settings' && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <section className="workspace-page settings-page">
          <p className="eyebrow">ACCOUNT</p>
          <h1>Settings</h1>
          <article className="workspace-card settings-card">
            <div><span>Display name</span><strong>{authUser.displayName || 'Not set'}</strong></div>
            <div><span>Email</span><strong>{authUser.email}</strong></div>
          </article>
        </section>
      </WorkspaceShell>
    )
  }
  if (location.pathname === '/coach' && authUser.authenticated) {
    return (
      <WorkspaceShell authUser={authUser} apiState={apiState} onLogout={handleLogout}>
        <section className="workspace-page coach-page">
          <p className="eyebrow">AI CAREER COACH</p>
          <h1>Coach</h1>
          <article className="workspace-card coach-placeholder">
            <h2>Choose an analysis to begin</h2>
            <p>Select a saved analysis to restore its resume, job description, and chat context.</p>
            <Link className="dashboard-new-button" to="/analyses">Browse analyses</Link>
          </article>
        </section>
      </WorkspaceShell>
    )
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" to={authUser.authenticated ? '/dashboard' : '/'} aria-label="Careerly home">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>careerly</span>
        </Link>
        <div className="topbar-actions">
          {authUser.authenticated && (
            <nav className="workspace-nav" aria-label="Careerly workspace">
              <NavLink to="/dashboard">Dashboard</NavLink>
              <NavLink to="/analyses">Analyses</NavLink>
              <NavLink to="/resumes">Resumes</NavLink>
              <NavLink to="/coach">AI Coach</NavLink>
              <NavLink className="workspace-nav-new" to="/analyze">+ New Analysis</NavLink>
            </nav>
          )}
          <div className={`connection connection--${apiState}`} role="status">
            <span className="connection-dot" aria-hidden="true" />
            {connectionText}
          </div>
          {authUser.authenticated ? (
            <div className="account-menu-wrap">
              <button
                className="account-button"
                type="button"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                {authUser.displayName || authUser.email} <span aria-hidden="true">▾</span>
              </button>
              {accountMenuOpen && (
                <div className="account-menu">
                  <Link to="/dashboard" onClick={() => setAccountMenuOpen(false)}>Dashboard</Link>
                  <Link to="/resumes" onClick={() => setAccountMenuOpen(false)}>Resume Vault</Link>
                  <Link to="/settings" onClick={() => setAccountMenuOpen(false)}>Settings</Link>
                  <button type="button" onClick={() => void handleLogout()}>Sign out</button>
                </div>
              )}
            </div>
          ) : (
            <button className="account-button" type="button" onClick={() => setAuthMode('login')}>
              Sign in
            </button>
          )}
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
                  <strong>{resume ? resume.name : restoredResumeName || 'Choose your resume'}</strong>
                  <span>{resume
                    ? `${(resume.size / 1024).toFixed(0)} KB · Select to replace`
                    : restoredResumeName
                      ? 'Saved resume context restored · Select to replace'
                      : 'Select a file from your device'}
                  </span>
                </span>
                <input
                  id="resume"
                  name="resume"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => {
                    const selectedFile = event.target.files?.[0] ?? null
                    setResume(selectedFile)
                    if (selectedFile) {
                      setRestoredResumeName('')
                      setSelectedResumeId('')
                    }
                    setAnalysisError('')
                  }}
                />
              </label>
              {authUser.authenticated && resumeVault.length > 0 && (
                <label className="vault-select-row">
                  <span>Or use a saved resume</span>
                  <select
                    value={selectedResumeId}
                    onChange={(event) => {
                      setSelectedResumeId(event.target.value)
                      if (event.target.value) setResume(null)
                      setRestoredResumeName('')
                      setAnalysisError('')
                    }}
                  >
                    <option value="">Upload a file instead</option>
                    {resumeVault.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}{item.defaultResume ? ' · Default' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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

      {report && <MatchResults report={report} onSave={handleSaveAnalysis} />}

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

      {authMode && (
        <div className="account-modal-backdrop" role="presentation" onMouseDown={() => {
          setAuthMode(null)
          setAuthForgotMode(false)
          setPasswordResetToken('')
          setAuthError('')
          setAuthSuccess('')
        }}>
          <section className="account-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="account-modal-close" type="button" aria-label="Close" onClick={() => {
              setAuthMode(null)
              setAuthForgotMode(false)
              setPasswordResetToken('')
              setAuthError('')
              setAuthSuccess('')
            }}>×</button>
            <p className="eyebrow">
              {passwordResetToken ? 'RESET YOUR PASSWORD' : authForgotMode ? 'PASSWORD RECOVERY' : authMode === 'signup' ? 'CREATE YOUR CAREERLY ACCOUNT' : 'WELCOME BACK'}
            </p>
            <h2 id="auth-title">
              {passwordResetToken ? 'Choose a new password.' : authForgotMode ? 'Reset your password.' : authMode === 'signup' ? 'Create an account.' : 'Sign in.'}
            </h2>

            {passwordResetToken ? (
              <form onSubmit={handlePasswordReset} noValidate>
                <label>
                  New password
                  <input type="password" value={authPassword} minLength={8} maxLength={128} onChange={(event) => setAuthPassword(event.target.value)} autoComplete="new-password" />
                </label>
                {authError && <p className="form-error" role="alert">{authError}</p>}
                {authSuccess && <p className="auth-success">{authSuccess}</p>}
                <button className="primary-button" type="submit" disabled={authLoading}>
                  {authLoading ? 'Please wait…' : 'Reset password'}
                </button>
              </form>
            ) : authForgotMode ? (
              <form onSubmit={handleForgotPassword} noValidate>
                <label>
                  Email address
                  <input type="email" value={authEmail} maxLength={320} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" />
                </label>
                {authError && <p className="form-error" role="alert">{authError}</p>}
                {authSuccess && <p className="auth-success">{authSuccess}</p>}
                <button className="primary-button" type="submit" disabled={authLoading}>
                  {authLoading ? 'Please wait…' : 'Send reset link'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAuthSubmit} noValidate>
                {authMode === 'signup' && (
                  <label>
                    Display name
                    <input type="text" value={authDisplayName} minLength={2} maxLength={100} onChange={(event) => setAuthDisplayName(event.target.value)} autoComplete="name" />
                  </label>
                )}
                <label>
                  Email address
                  <input type="email" value={authEmail} maxLength={320} onChange={(event) => setAuthEmail(event.target.value)} autoComplete="email" />
                </label>
                <label>
                  Password
                  <input type="password" value={authPassword} minLength={8} maxLength={128} onChange={(event) => setAuthPassword(event.target.value)} autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} />
                </label>
                {authError && <p className="form-error" role="alert">{authError}</p>}
                <button className="primary-button" type="submit" disabled={authLoading}>
                  {authLoading ? 'Please wait…' : authMode === 'signup' ? 'Create account' : 'Sign in'}
                </button>
              </form>
            )}

            {!passwordResetToken && !authForgotMode && authMode === 'login' && (
              <button className="auth-mode-button" type="button" onClick={() => {
                setAuthError('')
                setAuthSuccess('')
                setAuthForgotMode(true)
              }}>Forgot your password?</button>
            )}
            {!passwordResetToken && authForgotMode && (
              <button className="auth-mode-button" type="button" onClick={() => {
                setAuthError('')
                setAuthSuccess('')
                setAuthForgotMode(false)
              }}>Back to sign in</button>
            )}
            {!passwordResetToken && !authForgotMode && (
              <button className="auth-mode-button" type="button" onClick={() => {
                setAuthError('')
                setAuthSuccess('')
                setAuthMode(authMode === 'signup' ? 'login' : 'signup')
              }}>
                {authMode === 'signup' ? 'Already have an account? Sign in' : 'New to Careerly? Create an account'}
              </button>
            )}
          </section>
        </div>
      )}

      
      <footer className="page-footer">
        <span className="brand brand--footer"><span className="brand-mark" aria-hidden="true">C</span> careerly</span>
        <span>Your experience is yours. We'll help you make the most of it.</span>
      </footer>
    </main>
  )
}

function WorkspaceShell({
  authUser,
  apiState,
  onLogout,
  children,
}: {
  authUser: AuthUser
  apiState: ApiState
  onLogout: () => void
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const connectionText = {
    checking: 'Checking API connection',
    connected: 'API connected',
    disconnected: 'API unavailable',
  }[apiState]

  return (
    <main className="app-shell workspace-shell">
      <header className="topbar">
        <Link className="brand" to="/dashboard" aria-label="Careerly dashboard">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>careerly</span>
        </Link>
        <div className="topbar-actions">
          <div className={`connection connection--${apiState}`} role="status">
            <span className="connection-dot" aria-hidden="true" />
            {connectionText}
          </div>
          <nav className="workspace-nav" aria-label="Careerly workspace">
            <NavLink to="/dashboard">Dashboard</NavLink>
            <NavLink to="/analyses">Analyses</NavLink>
            <NavLink to="/resumes">Resumes</NavLink>
            <NavLink to="/coach">AI Coach</NavLink>
            <NavLink className="workspace-nav-new" to="/analyze">+ New Analysis</NavLink>
          </nav>
          <div className="account-menu-wrap">
            <button
              className="account-button"
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {authUser.displayName || authUser.email} <span aria-hidden="true">▾</span>
            </button>
            {menuOpen && (
              <div className="account-menu">
                <Link to="/dashboard" onClick={() => setMenuOpen(false)}>Dashboard</Link>
                <Link to="/resumes" onClick={() => setMenuOpen(false)}>Resume Vault</Link>
                <Link to="/settings" onClick={() => setMenuOpen(false)}>Settings</Link>
                <button type="button" onClick={onLogout}>Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>
      {children}
    </main>
  )
}

function ResumeVaultPage({ items, onChanged }: { items: ResumeVaultItem[]; onChanged: () => void }) {
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [state, setState] = useState<RequestState>('idle')
  const [error, setError] = useState('')

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!file) {
      setError('Choose a PDF or DOCX resume.')
      return
    }
    if (!isSupportedResume(file) || file.size > MAX_FILE_SIZE) {
      setError('Resume must be PDF or DOCX and 10 MB or smaller.')
      return
    }
    const formData = new FormData()
    formData.append('title', title.trim() || file.name.replace(/\.(pdf|docx)$/i, ''))
    formData.append('resume', file)
    setState('loading')
    try {
      const response = await fetch(`${apiBaseUrl}/api/resumes`, {
        method: 'POST', credentials: 'include', body: formData,
      })
      if (!response.ok) throw new Error(await responseError(response))
      setTitle('')
      setFile(null)
      onChanged()
      setState('idle')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save resume.')
      setState('error')
    }
  }

  async function setDefault(id: string) {
    const response = await fetch(`${apiBaseUrl}/api/resumes/${encodeURIComponent(id)}/default`, {
      method: 'POST', credentials: 'include',
    })
    if (response.ok) onChanged()
  }

  async function remove(id: string) {
    if (!window.confirm('Permanently delete this saved resume text?')) return
    const response = await fetch(`${apiBaseUrl}/api/resumes/${encodeURIComponent(id)}`, {
      method: 'DELETE', credentials: 'include',
    })
    if (response.ok) onChanged()
  }

  return (
    <section className="workspace-page resume-vault-page">
      <p className="eyebrow">RESUME VAULT</p>
      <h1>Your resumes</h1>
      <p className="workspace-intro">Store reusable resume versions and select one when analyzing a new role.</p>
      <form className="workspace-card resume-vault-upload" onSubmit={upload}>
        <div>
          <label htmlFor="resume-vault-title">Version name</label>
          <input id="resume-vault-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} placeholder="Product Engineer — 2026" />
        </div>
        <div>
          <label htmlFor="resume-vault-file">Resume file</label>
          <input id="resume-vault-file" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </div>
        <button className="dashboard-new-button" type="submit" disabled={state === 'loading'}>{state === 'loading' ? 'Saving…' : 'Save resume'}</button>
        {error && <p className="form-error">{error}</p>}
      </form>
      <div className="resume-vault-grid">
        {items.map((item) => (
          <article className="workspace-card resume-vault-card" key={item.id}>
            <div className="resume-vault-card-heading">
              <h2>{item.title}</h2>
              {item.defaultResume && <span className="resume-default-badge">Default</span>}
            </div>
            <p>{item.originalFileName}</p>
            <p className="resume-vault-preview">{item.resumeText.slice(0, 180)}{item.resumeText.length > 180 ? '…' : ''}</p>
            <div className="resume-vault-actions">
              {!item.defaultResume && <button type="button" onClick={() => void setDefault(item.id)}>Make default</button>}
              <button className="resume-vault-delete" type="button" onClick={() => void remove(item.id)}>Delete</button>
            </div>
          </article>
        ))}
        {items.length === 0 && <article className="workspace-card resume-vault-empty"><h2>No saved resumes yet</h2><p>Add one above to reuse it in future analyses.</p></article>}
      </div>
    </section>
  )
}

function DashboardPage({
  authUser,
  savedAnalyses,
  averageMatchScore,
  skillPriorities,
  onRestore,
}: {
  authUser: AuthUser
  savedAnalyses: SavedAnalysis[]
  averageMatchScore: number
  skillPriorities: Array<[string, number]>
  onRestore: (saved: SavedAnalysis) => Promise<void>
}) {
  const navigate = useNavigate()
  const improvementCount = savedAnalyses.reduce((total, saved) =>
    total + (saved.report?.resumeImprovements?.length ?? 0), 0)
  const gapCount = new Set(skillPriorities.map(([skill]) => skill)).size

  return (
    <section className="workspace-page dashboard-page">
      <div className="dashboard-welcome">
        <div>
          <p className="eyebrow">YOUR CAREER WORKSPACE</p>
          <h1>Welcome back{authUser.displayName ? `, ${authUser.displayName}` : ''}.</h1>
          <p>You're making strong progress.</p>
        </div>
        <button className="dashboard-new-button" type="button" onClick={() => navigate('/analyze')}>
          Analyze new opportunity
        </button>
      </div>

      <div className="dashboard-summary" aria-label="Career dashboard summary">
        <article><span>Average match score</span><strong>{savedAnalyses.length === 0 ? '—' : `${averageMatchScore}%`}</strong></article>
        <article><span>Analyses saved</span><strong>{savedAnalyses.length}</strong></article>
        <article><span>Improvements found</span><strong>{improvementCount}</strong></article>
      </div>

      <div className="dashboard-content-grid">
        <section className="dashboard-recent">
          <div className="dashboard-section-heading">
            <h2>Recent analyses</h2>
            <Link className="dashboard-view-all" to="/analyses">View all</Link>
          </div>
          {savedAnalyses.length === 0 ? (
            <div className="dashboard-empty-state">
              <h3>Start your first career analysis</h3>
              <p>Upload a resume and job description to see your match, skill gaps, and practical next steps.</p>
              <button className="dashboard-new-button" type="button" onClick={() => navigate('/analyze')}>Analyze a role</button>
            </div>
          ) : savedAnalyses.slice(0, 5).map((saved) => {
            const skillGapCount = saved.report.skillGaps.filter((gap) => gap.evidenceStatus === 'NOT_MENTIONED').length
            return (
              <article className="saved-analysis-card dashboard-analysis-card" key={saved.id}>
                <button className="saved-analysis-open" type="button" onClick={() => void onRestore(saved)}>
                  <strong>{saved.title}</strong>
                  <span>{saved.matchScore}/100 · {skillGapCount} skill gaps · {new Date(saved.createdAt).toLocaleDateString()}</span>
                </button>
                <Link className="saved-analysis-delete" to={`/analyses/${saved.id}`}>View details</Link>
              </article>
            )
          })}
        </section>

        <aside className="dashboard-priorities">
          <h2>Top skill gaps</h2>
          {gapCount === 0 ? <p>No recurring gaps identified yet.</p> : skillPriorities.map(([skill, count]) => (
            <div className="skill-priority" key={skill}>
              <span>{skill}</span>
              <strong>{count}</strong>
            </div>
          ))}
          {savedAnalyses[0] && (
            <button className="dashboard-continue-button" type="button" onClick={() => void onRestore(savedAnalyses[0])}>
              Continue latest analysis
            </button>
          )}
        </aside>
      </div>
    </section>
  )
}

function AnalysesPage({
  savedAnalyses,
  onRestore,
  onDelete,
}: {
  savedAnalyses: SavedAnalysis[]
  onRestore: (saved: SavedAnalysis) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'newest' | 'score' | 'gaps'>('newest')
  const query = search.trim().toLowerCase()
  const filtered = savedAnalyses
    .filter((saved) => !query || `${saved.title} ${saved.resumeFileName ?? ''} ${saved.jobDescription}`.toLowerCase().includes(query))
    .sort((a, b) => {
      if (sort === 'score') return b.matchScore - a.matchScore
      if (sort === 'gaps') return b.report.skillGaps.length - a.report.skillGaps.length
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })

  return (
    <section className="workspace-page analyses-page">
      <p className="eyebrow">SAVED WORK</p>
      <h1>Analyses</h1>
      <div className="analyses-toolbar">
        <input type="search" aria-label="Search analyses" placeholder="Search analyses" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label>
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value as 'newest' | 'score' | 'gaps')}>
            <option value="newest">Newest</option>
            <option value="score">Highest match</option>
            <option value="gaps">Most skill gaps</option>
          </select>
        </label>
      </div>
      <div className="saved-analysis-list analyses-list">
        {filtered.length === 0 ? <p className="saved-empty">No analyses found.</p> : filtered.map((saved) => (
          <article className="saved-analysis-card" key={saved.id}>
            <button className="saved-analysis-open" type="button" onClick={() => void onRestore(saved)}>
              <strong>{saved.title}</strong>
              <span>{saved.matchScore}/100 · {saved.report.skillGaps.length} skill gaps · {new Date(saved.createdAt).toLocaleDateString()}</span>
            </button>
            <Link className="analysis-details-link" to={`/analyses/${saved.id}`}>Details</Link>
            <button className="saved-analysis-delete" type="button" onClick={() => void onDelete(saved.id)}>Delete</button>
          </article>
        ))}
      </div>
    </section>
  )
}

function AnalysisDetailsPage({ onRestore }: { onRestore: (saved: SavedAnalysis) => Promise<void> }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [saved, setSaved] = useState<SavedAnalysis | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    let active = true
    fetch(`${apiBaseUrl}/api/analyses/${encodeURIComponent(id)}`, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseError(response))
        return await response.json() as SavedAnalysis
      })
      .then((analysis) => {
        if (active) setSaved(analysis)
      })
      .catch((detail: unknown) => {
        if (active) setError(detail instanceof Error ? detail.message : 'Could not load this analysis.')
      })
    return () => { active = false }
  }, [id])

  if (error) return <section className="workspace-page"><p className="form-error" role="alert">{error}</p></section>
  if (!saved) return <section className="workspace-page"><p>Loading analysis…</p></section>

  return (
    <section className="workspace-page analysis-details-page">
      <button className="analysis-back-link" type="button" onClick={() => navigate('/analyses')}>← All analyses</button>
      <p className="eyebrow">SAVED ANALYSIS · {new Date(saved.createdAt).toLocaleDateString()}</p>
      <div className="analysis-details-heading">
        <h1>{saved.title}</h1>
        <button className="dashboard-new-button" type="button" onClick={() => void onRestore(saved)}>Continue in workspace</button>
      </div>
      <div className="analysis-details-summary">
        <div className="score-ring score-ring--result" role="img" aria-label={`Match score: ${saved.report.matchScore} percent`} style={{ '--score': `${saved.report.matchScore}%` } as CSSProperties}>
          <span>{saved.report.matchScore}<small>%</small></span>
        </div>
        <div><h2>{saved.report.summary}</h2><p>{saved.report.scoreExplanation}</p></div>
      </div>
      <div className="analysis-details-grid">
        <section className="workspace-card">
          <h2>Skill gaps</h2>
          {saved.report.skillGaps.map((gap) => <article key={gap.skill}><strong>{gap.skill}</strong><p>{gap.recommendation}</p></article>)}
        </section>
        <section className="workspace-card">
          <h2>Resume improvements</h2>
          <ul>{saved.report.resumeImprovements.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        </section>
        <section className="workspace-card">
          <h2>Skills you can demonstrate</h2>
          {saved.report.matchedSkills.map((item) => <article key={item.skill}><strong>{item.skill}</strong><p>{item.evidence}</p></article>)}
        </section>
        <section className="workspace-card">
          <h2>Career insights</h2>
          <ul>{saved.report.careerInsights.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        </section>
      </div>
    </section>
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

function MatchResults({ report, onSave }: { report: MatchReport; onSave: () => void }) {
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
        <div className="results-heading-actions">
          <button className="save-analysis-button" type="button" onClick={onSave}>Save analysis</button>
          <span className="result-label">{matchLabel}</span>
        </div>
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

export default function App() {
  return (
    <BrowserRouter>
      <CareerlyApp />
    </BrowserRouter>
  )
}
