import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const report = {
  matchScore: 82,
  scoreExplanation: 'Strong evidence for the core requirements.',
  summary: 'Your experience aligns well with this role.',
  matchedSkills: [{ skill: 'Java', evidence: 'Built Java backend services.' }],
  skillGaps: [{
    skill: 'Kubernetes',
    evidenceStatus: 'NOT_MENTIONED',
    recommendation: 'Consider learning Kubernetes if relevant to your goals.',
  }],
  resumeImprovements: ['Move your Java experience higher.'],
  careerInsights: ['Explore backend engineering roles.'],
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Careerly', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  it('validates resume, job description, and provider consent before submitting', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.upload(
      screen.getByLabelText(/select a file from your device/i),
      new File(['resume text'], 'resume.pdf', { type: 'application/pdf' }),
    )
    await user.type(screen.getByRole('textbox', { name: 'Job description' }), 'Java developer')
    await user.click(screen.getByRole('button', { name: /analyze my match/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Consent is required before sending your resume to the AI provider.',
    )
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/analyze'))).toHaveLength(0)
  })

  it('submits the resume and displays all analysis results', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/analyze')) {
        return jsonResponse(report)
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.upload(
      screen.getByLabelText(/select a file from your device/i),
      new File(['resume text'], 'resume.pdf', { type: 'application/pdf' }),
    )
    await user.type(screen.getByRole('textbox', { name: 'Job description' }), 'Java developer')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /analyze my match/i }))

    expect(await screen.findByRole('heading', { name: 'A clearer picture.' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Match score: 82 percent' })).toBeInTheDocument()
    expect(screen.getByText('Built Java backend services.')).toBeInTheDocument()
    expect(screen.getByText('Consider learning Kubernetes if relevant to your goals.')).toBeInTheDocument()
    expect(screen.getByText('Move your Java experience higher.')).toBeInTheDocument()
    expect(screen.getByText('Explore backend engineering roles.')).toBeInTheDocument()

    const request = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/api/analyze'))
    expect(request?.[1]?.method).toBe('POST')
    expect(request?.[1]?.body).toBeInstanceOf(FormData)
    expect((request?.[1]?.body as FormData).get('jobDescription')).toBe('Java developer')
    expect((request?.[1]?.body as FormData).get('consentToExternalProcessing')).toBe('true')
    expect((request?.[1]?.body as FormData).get('conversationId')).toEqual(expect.any(String))
  })

  it('shows provider errors from resume analysis', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      return jsonResponse({
        code: 'AI_PROVIDER_NOT_CONFIGURED',
        message: 'Configure the AI provider before analyzing a resume.',
      }, 503)
    })
    render(<App />)

    await user.upload(
      screen.getByLabelText(/select a file from your device/i),
      new File(['resume text'], 'resume.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    )
    await user.type(screen.getByRole('textbox', { name: 'Job description' }), 'Java developer')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /analyze my match/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Configure the AI provider before analyzing a resume.',
    )
  })

  it('preserves chat history when a resume is reanalyzed', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/ai/chat')) {
        return jsonResponse({ answer: 'Focus on measurable Java project results.' })
      }
      if (String(input).endsWith('/api/analyze')) {
        return jsonResponse(report)
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.type(screen.getByLabelText(/what would you like help with/i), 'How should I tailor my resume?')
    await user.click(screen.getByRole('button', { name: /send message/i }))
    expect(await screen.findByText('Focus on measurable Java project results.')).toBeInTheDocument()

    await user.upload(
      screen.getByLabelText(/select a file from your device/i),
      new File(['updated resume text'], 'resume.pdf', { type: 'application/pdf' }),
    )
    await user.type(screen.getByRole('textbox', { name: 'Job description' }), 'Java developer')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /analyze my match/i }))

    expect(await screen.findByText('Resume and job context updated. Previous conversation history is preserved.'))
      .toBeInTheDocument()
    expect(screen.getByText('How should I tailor my resume?')).toBeInTheDocument()
    expect(screen.getByText('Focus on measurable Java project results.')).toBeInTheDocument()
  })

  it('sends a career question and renders the model answer', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/ai/chat')) {
        return jsonResponse({ answer: 'Practice explaining your Java projects.' })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.type(screen.getByLabelText(/what would you like help with/i), 'How do I prepare?')
    await user.click(screen.getByRole('button', { name: /send message/i }))

    expect(await screen.findByText('Practice explaining your Java projects.')).toBeInTheDocument()
    const request = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/api/ai/chat'))
    expect(request?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(request?.[1]?.body))).toEqual(expect.objectContaining({
      question: 'How do I prepare?',
      history: [],
      conversationId: expect.any(String),
    }))
  })

  it('offers and selects suggested questions', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'What skills should I learn next?' }))

    expect(screen.getByLabelText(/what would you like help with/i)).toHaveValue('What skills should I learn next?')
  })

  it('confirms history loss and clears the session after a confirmed reload', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/ai/chat')) {
        return jsonResponse({ answer: 'Practice explaining Java architecture.' })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.type(screen.getByLabelText(/what would you like help with/i), 'How should I prepare?')
    await user.click(screen.getByRole('button', { name: /send message/i }))
    await screen.findByText('Practice explaining Java architecture.')

    const unloadEvent = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unloadEvent)
    expect(unloadEvent.defaultPrevented).toBe(true)

    window.dispatchEvent(new Event('pagehide'))
    expect(sessionStorage.getItem('careerly.chatHistory')).toBeNull()
    expect(sessionStorage.getItem('careerly.conversationId')).toBeNull()
  })

  it('starts a new chat and rotates context while preserving CV and JD state', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/ai/chat')) {
        return jsonResponse({ answer: 'Practice explaining your Java projects.' })
      }
      if (String(input).endsWith('/api/ai/chat/context/rotate')) {
        return jsonResponse({ rotated: true })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<App />)

    await user.type(screen.getByLabelText(/what would you like help with/i), 'How do I prepare?')
    await user.click(screen.getByRole('button', { name: /send message/i }))
    expect(await screen.findByText('Practice explaining your Java projects.')).toBeInTheDocument()

    const oldConversationId = sessionStorage.getItem('careerly.conversationId')
    await user.click(screen.getByRole('button', { name: /new chat/i }))

    expect(await screen.findByText('New chat started. Resume and job context are retained.')).toBeInTheDocument()
    expect(screen.queryByText('How do I prepare?')).not.toBeInTheDocument()
    expect(screen.queryByText('Practice explaining your Java projects.')).not.toBeInTheDocument()

    const rotationRequest = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith('/api/ai/chat/context/rotate'))
    expect(rotationRequest?.[1]?.method).toBe('POST')
    const rotationBody = JSON.parse(String(rotationRequest?.[1]?.body)) as {
      oldConversationId: string
      newConversationId: string
    }
    expect(rotationBody.oldConversationId).toBe(oldConversationId)
    expect(rotationBody.newConversationId).not.toBe(oldConversationId)
    expect(sessionStorage.getItem('careerly.conversationId')).toBe(rotationBody.newConversationId)
  })

  it('shows a clear message for an incorrect password', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/me')) {
        return jsonResponse({ authenticated: false })
      }
      if (String(input).endsWith('/api/auth/login')) {
        return jsonResponse({ detail: 'Email or password is incorrect.' }, 401)
      }
      return jsonResponse({ message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'person@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    const signInButtons = screen.getAllByRole('button', { name: 'Sign in' })
    await user.click(signInButtons[signInButtons.length - 1])

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.')
  })

  it('shows a clear message when creating an account with an existing email', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/me')) {
        return jsonResponse({ authenticated: false })
      }
      if (String(input).endsWith('/api/auth/signup')) {
        return jsonResponse({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account already exists with this email. Sign in or use another email.',
        }, 409)
      }
      return jsonResponse({ message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.click(screen.getByRole('button', { name: 'New to Careerly? Create an account' }))
    await user.type(screen.getByLabelText('Display name'), 'Existing User')
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'existing@example.com')
    await user.type(screen.getByLabelText('Password'), 'Password123!')
    const createButtons = screen.getAllByRole('button', { name: 'Create account' })
    await user.click(createButtons[createButtons.length - 1])

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account already exists with this email. Sign in or use another email.',
    )
  })

  it('shows dashboard metrics and saved-analysis quick actions for a signed-in user', async () => {
    const user = userEvent.setup()
    const savedReport = {
      ...report,
      resumeImprovements: ['Move Java experience higher.', 'Add measurable results.'],
    }
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/me')) {
        return jsonResponse({ authenticated: true, id: 'user-1', email: 'alex@example.com', displayName: 'Alex' })
      }
      if (String(input).endsWith('/api/analyses')) {
        return jsonResponse([{
          id: 'analysis-1',
          title: 'Senior Java Engineer',
          jobDescription: 'Java Spring backend role',
          matchScore: 82,
          createdAt: '2026-10-30T10:00:00Z',
          resumeFileName: 'alex.pdf',
          report: savedReport,
        }])
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.click(await screen.findByRole('button', { name: 'Alex' }))

    expect(screen.getByRole('heading', { name: 'Welcome back, Alex.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Career dashboard summary')).toHaveTextContent('Saved analyses1')
    expect(screen.getByLabelText('Career dashboard summary')).toHaveTextContent('Average match82/100')
    expect(screen.getByText('Kubernetes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Analyze a new role' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue latest analysis' })).toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: 'Search saved analyses' }), 'missing role')
    expect(screen.getByText('No saved analyses match your search.')).toBeInTheDocument()
  })

  it('offers password reset from the sign-in dialog', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/me')) {
        return jsonResponse({ authenticated: false })
      }
      if (String(input).endsWith('/api/auth/password/forgot')) {
        return jsonResponse({ message: 'If an account exists for this email, a password reset link has been sent.' })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'person@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByText(
      'If an account exists for this email, a password reset link has been sent.',
    )).toBeInTheDocument()
  })

  it('cancels a new chat without clearing history', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async (input) => {
      if (String(input).endsWith('/api/health')) {
        return jsonResponse({ status: 'UP' })
      }
      if (String(input).endsWith('/api/ai/chat')) {
        return jsonResponse({ answer: 'Keep this conversation focused.' })
      }
      return jsonResponse({ code: 'UNEXPECTED_REQUEST', message: 'Unexpected request.' }, 500)
    })
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<App />)

    await user.type(screen.getByLabelText(/what would you like help with/i), 'Should I stay?')
    await user.click(screen.getByRole('button', { name: /send message/i }))
    expect(await screen.findByText('Keep this conversation focused.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /new chat/i }))

    expect(screen.getByText('Should I stay?')).toBeInTheDocument()
    expect(screen.getByText('Keep this conversation focused.')).toBeInTheDocument()
  })

  it('displays a chat error and enforces question validation', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: /send message/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a question to continue.')
    await waitFor(() => {
      expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/ai/chat'))).toHaveLength(0)
    })
  })
})
