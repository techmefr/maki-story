import { expect, request, test } from '@playwright/test'
import type { APIRequestContext, Locator, Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

export const RUN_ID = process.env.E2E_RUN_ID ?? String(Date.now())
export const E2E_PASSWORD = 'e2e-password-123'
export const PARENT_NAME = 'Parent'
export const PROFILE_PIN = '123456'

export interface IE2eAccount {
    email: string
    password: string
    familyName: string
}

export const accountFor = (label: string): IE2eAccount => ({
    email: `e2e-${RUN_ID}-${label}@tantara.test`,
    password: E2E_PASSWORD,
    familyName: `Famille ${label}`,
})

export const uniqueAccount = (label: string): IE2eAccount => accountFor(`${label}-${randomUUID().slice(0, 8)}`)

export const signIn = async (api: APIRequestContext, account: IE2eAccount): Promise<void> => {
    const registered = await api.post('/api/auth/register', {
        data: { email: account.email, password: account.password, familyName: account.familyName, parentName: PARENT_NAME },
    })
    if (registered.status() === 409) {
        const response = await api.post('/api/auth/login', { data: { email: account.email, password: account.password } })
        expect(response.ok()).toBeTruthy()
        return
    }
    expect(registered.ok()).toBeTruthy()
}

export const login = async (page: Page): Promise<void> => {
    await signIn(page.request, accountFor(test.info().project.name))
    await page.goto('/profiles')
    await expect(page).toHaveURL(/\/profiles/)
}

export const useProfile = async (api: APIRequestContext, name: string): Promise<string> => {
    await api.post('/api/auth/profile', { data: { memberId: null } })
    const members = (await (await api.get('/api/members')).json()) as IApiMember[]
    const member = members.find(item => item.name === name)
    expect(member).toBeTruthy()
    const proof = member!.hasCode ? { code: member!.codeKind === 'symbols' ? '0000' : PROFILE_PIN } : { newCode: { kind: 'pin', value: PROFILE_PIN } }
    const response = await api.post('/api/auth/profile', { data: { memberId: member!.id, ...proof } })
    expect(response.ok()).toBeTruthy()
    return member!.id
}

export const PNG_PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
)

export const pngFile = (name: string): { name: string; mimeType: string; buffer: Buffer } => ({
    name,
    mimeType: 'image/png',
    buffer: PNG_PIXEL,
})

export const enterPin = async (page: Page, pin: string): Promise<void> => {
    for (const digit of pin) {
        await page.getByRole('button', { name: `Chiffre ${digit}`, exact: true }).click()
    }
    await page.getByRole('button', { name: 'Valider' }).click()
}

export const CHILD_SYMBOLS = ['Étoile', 'Étoile', 'Étoile', 'Étoile']

export const enterSymbols = async (page: Page, labels: string[]): Promise<void> => {
    for (const label of labels) {
        await page.getByRole('button', { name: label, exact: true }).click()
    }
    await page.getByRole('button', { name: 'OK', exact: true }).click()
}

export const unlockProfile = async (page: Page, pin = PROFILE_PIN): Promise<void> => {
    const heading = page.getByRole('heading', { name: /Crée ton code|Entre ton code/ })
    await expect(heading).toBeVisible()
    const isCreating = ((await heading.textContent()) ?? '').includes('Crée')
    if ((await page.getByRole('button', { name: 'Étoile', exact: true }).count()) > 0) {
        await enterSymbols(page, CHILD_SYMBOLS)
        return
    }
    await enterPin(page, pin)
    if (isCreating) {
        await expect(page.getByRole('heading', { name: 'Confirme ton code' })).toBeVisible()
        await enterPin(page, pin)
    }
}

export const chooseProfile = async (page: Page, name: string, pin = PROFILE_PIN): Promise<void> => {
    await page.goto('/profiles')
    await page.locator('button.card', { hasText: name }).first().click()
    await unlockProfile(page, pin)
    await expect(page).not.toHaveURL(/\/profiles/)
    await expect(page.locator('.curtain')).toHaveClass(/curtain--idle/)
}

export const openSwitcher = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: 'Réglages' }).click()
    await page.getByRole('button', { name: 'Changer de profil' }).click()
}

export const switchProfile = async (page: Page, name: string): Promise<void> => {
    await openSwitcher(page)
    await page.locator('.sheet button.card', { hasText: name }).first().click()
    await unlockProfile(page)
    await expect(page.locator('.sheet')).toHaveCount(0)
}

export const addMember = async (
    page: Page,
    name: string,
    role: 'Parent' | 'Proche' | 'Enfant',
    pin = PROFILE_PIN,
): Promise<void> => {
    await page.goto('/family/add')
    await page.getByPlaceholder('Maman, Mamie, Lova…').fill(name)
    await page.getByRole('button', { name: role, exact: true }).click()
    if (role === 'Enfant') {
        await enterSymbols(page, CHILD_SYMBOLS)
    } else {
        await page.getByLabel('Code secret du profil').fill(pin)
    }
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page).toHaveURL(/\/family$/)
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
}

export const recordOnce = async (page: Page, _unused?: Locator, ms = 1300): Promise<void> => {
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Arrêter' })).toBeVisible()
    await page.waitForTimeout(ms)
    await page.getByRole('button', { name: 'Arrêter' }).click()
}

export const recordAndSend = async (page: Page, ms = 1300): Promise<void> => {
    await recordOnce(page, undefined, ms)
    await page.getByRole('button', { name: 'Envoyer', exact: true }).click()
}

export const apiJson = async <T>(page: Page, path: string): Promise<T> => {
    const response = await page.request.get(`/api${path}`)
    expect(response.ok()).toBeTruthy()
    return (await response.json()) as T
}

export const linesCard = (page: Page, pageNumber: number): Locator => page.locator(`[data-testid="page-step"][data-page="${pageNumber}"]`)

export const voiceCard = (page: Page, number: number): Locator => page.getByTestId(`voice-${number}`)

export const fillVoice = async (page: Page, number: number, text: string): Promise<void> => {
    await voiceCard(page, number).getByLabel('Texte', { exact: true }).fill(text)
}

export const newVoice = async (page: Page, number: number, name: string, reader: string | null = null): Promise<void> => {
    const card = voiceCard(page, number)
    await card.getByTestId('voice-new').click()
    await card.getByTestId('voice-new-name').fill(name)
    await card.getByTestId('voice-create').click()
    await expect(card.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
    if (reader !== null) {
        await card.getByTestId('reader-relative').click()
        await card.locator('.picker', { hasText: reader }).click()
    }
}

export const addVoice = async (page: Page): Promise<number> => {
    const before = await page.locator('[data-testid="page-step"] textarea').count()
    await page.getByTestId('voice-add').click()
    return before + 1
}

export const nextPage = async (page: Page): Promise<void> => {
    await page.getByTestId('page-next').click()
}

export const addLine = async (page: Page, pageNumber: number, character: string | null, text: string): Promise<void> => {
    const step = linesCard(page, pageNumber)
    await expect(step).toBeVisible()
    const filled = await step.locator('textarea').evaluateAll(nodes => nodes.filter(node => (node as HTMLTextAreaElement).value !== '').length)
    const total = await step.locator('textarea').count()
    let number = total
    if (filled === total) {
        number = await addVoice(page)
    }
    if (character !== null) {
        await voiceCard(page, number).getByRole('button', { name: character, exact: true }).click()
    }
    await fillVoice(page, number, text)
}

export const discardDraftIfAny = async (page: Page): Promise<void> => {
    const discard = page.getByTestId('discard-draft')
    const appeared = await discard.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)
    if (appeared) {
        await discard.click()
        await expect(discard).toHaveCount(0)
    }
}

export const startBook = async (page: Page, title: string): Promise<void> => {
    await page.goto('/books/new')
    await expect(page.getByRole('heading', { name: 'Le livre' })).toBeVisible()
    await discardDraftIfAny(page)
    await page.getByLabel('Titre du livre').fill(title)
    await expect(page.getByRole('heading', { name: 'Type de livre' })).toBeVisible()
}

export const nextStep = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: 'Suivant', exact: true }).click()
}

export const toPages = async (page: Page): Promise<void> => {
    const heading = page.getByRole('heading', { name: 'Les pages' })
    if (!(await heading.isVisible())) {
        await page.getByTestId('book-next').click()
    }
    await expect(heading).toBeVisible()
    await expect(page.getByTestId('page-step')).toBeVisible()
}

export const inviteByLink = async (page: Page, name?: string): Promise<void> => {
    await page.getByTestId('invite-tab-code').click()
    await page.getByTestId('invite-next').click()
    await page.getByTestId('invite-channel-LINK').click()
    await page.getByTestId('invite-next').click()
    await page.getByTestId('invite-next').click()
    if (name !== undefined) {
        await page.getByTestId('invite-name').fill(name)
    }
    while ((await page.getByTestId('invite-next').count()) > 0) {
        await page.getByTestId('invite-next').click()
    }
    await page.getByTestId('invite-create').click()
}

export const finishPages = async (page: Page): Promise<void> => {
    await page.getByTestId('pages-finish').click()
}

export const sendBook = async (page: Page): Promise<string> => {
    await page.getByTestId('book-save').click()
    await expect(page.getByTestId('send-done')).toBeVisible()
    await page.getByTestId('send-studio').click()
    await expect(page).toHaveURL(/\/books\/.+\/studio/)
    return page.url().split('/')[4] ?? ''
}


export const uniqueName = (base: string, projectName: string): string => `${base}-${projectName}`

export const fakeAudioBytes = (): Buffer => Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAHTEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBVJqWZTrIHfTbuMU6uEFlSua1OsggEwTbuMU6uEHFO7a1OsggHk', 'base64')

export const makeWav = (ms: number): Buffer => {
    const rate = 8000
    const samples = Math.round((rate * ms) / 1000)
    const data = Buffer.alloc(samples * 2)
    for (let i = 0; i < samples; i++) {
        data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), i * 2)
    }
    const header = Buffer.alloc(44)
    header.write('RIFF', 0)
    header.writeUInt32LE(36 + data.length, 4)
    header.write('WAVEfmt ', 8)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(1, 22)
    header.writeUInt32LE(rate, 24)
    header.writeUInt32LE(rate * 2, 28)
    header.writeUInt16LE(2, 32)
    header.writeUInt16LE(16, 34)
    header.write('data', 36)
    header.writeUInt32LE(data.length, 40)
    return Buffer.concat([header, data])
}

export interface IApiMember {
    id: string
    name: string
    role: string
    hasCode: boolean
    codeKind?: string | null
}

export interface IReadyLine {
    pageIndex: number
    character: string
    text: string
    memberName: string
}

export const uploadWav = async (page: Page, ms = 700): Promise<string> => {
    const response = await page.request.post('/api/files', { data: makeWav(ms), headers: { 'content-type': 'audio/wav' } })
    expect(response.ok()).toBeTruthy()
    return ((await response.json()) as { id: string }).id
}

export const ensureParentProfile = async (api: APIRequestContext): Promise<void> => {
    const state = (await (await api.get('/api/auth/me')).json()) as { memberId: string | null }
    if (state.memberId === null) {
        await useProfile(api, PARENT_NAME)
    }
}

export const createReadyBook = async (
    page: Page,
    title: string,
    kind: 'multi' | 'solo',
    lines: IReadyLine[],
): Promise<string> => {
    const api = await request.newContext({ baseURL: new URL(page.url()).origin, storageState: await page.context().storageState() })
    await ensureParentProfile(api)
    const members = (await (await api.get('/api/members')).json()) as IApiMember[]
    const find = (name: string): string => members.find(member => member.name === name)!.id
    const soloMemberId = kind === 'solo' ? find(lines[0]!.memberName) : null
    const created = await api.post('/api/books', {
        data: {
            title,
            kind,
            soloMemberId,
            imageDesc: '',
            pageFileIds: [],
            lines: lines.map(line => ({ pageIndex: line.pageIndex, character: line.character, text: line.text })),
        },
    })
    const { id } = (await created.json()) as { id: string }
    const book = (await (await api.get(`/api/books/${id}`)).json()) as { lines: { id: string }[] }
    await api.patch(`/api/books/${id}`, {
        data: { lines: book.lines.map((line, index) => ({ id: line.id, memberId: find(lines[index]!.memberName) })) },
    })
    for (const line of book.lines) {
        const upload = await api.post('/api/files', { data: makeWav(700), headers: { 'content-type': 'audio/wav' } })
        const fileId = ((await upload.json()) as { id: string }).id
        const response = await api.put(`/api/books/${id}/lines/${line.id}/audio`, { data: { fileId, ms: 700 } })
        expect(response.status(), await response.text()).toBe(200)
    }
    await api.patch(`/api/books/${id}`, { data: { status: 'ready' } })
    await api.dispose()
    return id
}

export const pickOption = async (page: Page, label: string, option: string | RegExp): Promise<void> => {
    await page.getByLabel(label, { exact: true }).click()
    await page.getByRole('option', { name: option }).click()
}

export const openMenuSection = async (page: Page, label: string): Promise<void> => {
    const header = page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${label}`) }).first()
    if ((await header.getAttribute('aria-expanded')) !== 'true') {
        await header.click()
    }
}

export const allowSpokenLanguages = async (api: APIRequestContext, codes: string[]): Promise<void> => {
    const members = (await (await api.get('/api/members')).json()) as { id: string; role: string }[]
    const parent = members.find(member => member.role === 'parent')!
    const response = await api.patch(`/api/members/${parent.id}/settings`, { data: { spokenLanguages: codes } })
    expect(response.ok(), await response.text()).toBeTruthy()
}

const SLOT_MINUTES = 30
const DAY_MINUTES = 24 * 60

export interface IE2eDayWindow {
    isOpen: boolean
    from: string
    to: string
}

const slotTime = (minutes: number): string => {
    const wrapped = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES
    return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`
}

const currentSlot = (): number => {
    const now = new Date()
    return Math.floor((now.getUTCHours() * 60 + now.getUTCMinutes()) / SLOT_MINUTES) * SLOT_MINUTES
}

export const openWindowNow = (): IE2eDayWindow => ({ isOpen: true, from: slotTime(currentSlot() - 60), to: slotTime(currentSlot() + 120) })

export const closedWindowNow = (): IE2eDayWindow => ({ isOpen: true, from: slotTime(currentSlot() + 120), to: slotTime(currentSlot() + 150) })

const CLOSING_MARGIN_MS = 120_000

export const windowClosingAtNextSlot = (): { window: IE2eDayWindow; msUntilClose: number } => {
    const now = new Date()
    const elapsed = (now.getUTCHours() * 60 + now.getUTCMinutes()) * 60_000 + now.getUTCSeconds() * 1000 + now.getUTCMilliseconds()
    const next = currentSlot() + SLOT_MINUTES
    const closing = next * 60_000 - elapsed < CLOSING_MARGIN_MS ? next + SLOT_MINUTES : next
    return { window: { isOpen: true, from: slotTime(closing - 60), to: slotTime(closing) }, msUntilClose: closing * 60_000 - elapsed }
}
