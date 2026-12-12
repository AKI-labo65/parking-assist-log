import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor, registerPlugin } from '@capacitor/core'
import './styles.css'
import { IS_LIQUID_GLASS_DEMO, IS_PREVIEW, STORAGE_KEYS, hasSeenTutorial, rememberTutorial } from './environment.js'
import { Tutorial, TutorialWelcome } from './Tutorial.jsx'
import { PANE_LABELS, WORKSPACE_OPTIONS, THREE_PANE_VIEWS, loadNavigationSide, loadPaneCount, loadWorkspaceViews, paneSides, saveNavigationSide, savePaneCount, saveWorkspaceViews } from './workspace.js'

const ParkingLiveActivity = registerPlugin('ParkingLiveActivity')
const ParkingNotification = registerPlugin('ParkingNotification')

// Vite removes this import from builds that do not use the demo mode.
const glassControls = import.meta.env.MODE === 'liquid-glass' ? await import('./demo/GlassControls.jsx') : null
const ParkingAction = glassControls?.GlassAction ?? 'button'
const GlassNavigation = glassControls?.GlassNavigation
const GlassTabStrip = glassControls?.GlassTabStrip

function isNativeIOS() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'
}

function isNativeAndroid() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

function nativeActivityRecords(records) {
  return records
    .filter((record) => record.status === 'parking' || record.status === 'issued')
    .map((record) => ({
      id: record.id,
      status: record.status,
      spot: getRecordSpot(record) || '',
      startedAt: record.startedAt,
      issuedAt: record.issuedAt,
    }))
}

async function syncParkingLiveActivities(records) {
  if (!isNativeIOS()) return
  try {
    await ParkingLiveActivity.sync({ records: nativeActivityRecords(records) })
  } catch {
    // The web and Android builds do not have this native plugin.
  }
}

async function syncParkingNotifications(records) {
  if (!isNativeAndroid()) return
  try {
    await ParkingNotification.sync({ records: nativeActivityRecords(records) })
  } catch {
    // The web and iOS builds do not have this Android plugin.
  }
}

const STORAGE_PREFIX = STORAGE_KEYS.records
const WORK_STORAGE_PREFIX = STORAGE_KEYS.work
const SETTINGS_STORAGE_KEY = STORAGE_KEYS.settings
const THEME_STORAGE_KEY = STORAGE_KEYS.theme
const COMMON_NOTES = ['サービス券1枚使用', '料金未発生', '操作ミス', '発行できず', '精算時間不明']
const REPORT_TYPES = [
  { id: 'normal', label: '通常', description: '1分30秒以内・問題なく発行' },
  { id: 'entryNoCertificate', label: '入店時：証明書未発行', description: '入店時に証明書が出ていなかった' },
  { id: 'issuanceDefect', label: '発行不具合', description: '1分30秒以内だが一度発行できなかった' },
  { id: 'entryMisoperation', label: '入店時：誤操作', description: '駐車証明・精算の誤操作があった' },
  { id: 'serviceTicket', label: '未発行＋サービス券', description: '証明書未発行でもサービス券で精算' },
  { id: 'custom', label: '自由入力', description: '定型文を使わず補足する' },
]
const REPORT_FLAGS = [
  { id: 'misoperationOnce', label: '駐車証明と精算の誤操作(1度のみ)' },
  { id: 'certificateIssued', label: '駐車証明発行済' },
  { id: 'issuanceFailedOnce', label: '1度発行不可' },
]
const COMMUTE_OPTIONS = ['車', '電車']
const RESTART_MESSAGES = ['引き続き現地にて対応いたします。', '現場離れます。']
const COMMON_WORK_MESSAGES = ['合流済み、現地にてオリエン完了しました。']
const WORK_CHECKPOINTS = [
  { key: 'startedAt', time: '10:00', title: '勤務開始', detail: '配置につきました' },
  { key: 'breakAt', time: '12:00', title: '休憩開始', detail: '配置一時解除' },
  { key: 'resumedAt', time: '15:00', title: '業務再開', detail: '配置につきました' },
  { key: 'eveningBreakAt', time: '18:00', title: '夕方休憩開始', detail: '配置一時解除' },
  { key: 'eveningResumedAt', time: '19:00', title: '夜間業務再開', detail: '配置につきました' },
  { key: 'endedAt', time: '21:00', title: '勤務終了', detail: '配置解除・店舗挨拶完了' },
].map((item) => ({ ...item, label: `${item.time} ${item.title}` }))
const WORK_STORES = [
  { id: 'storeA', defaultLabel: '杉栄店', arrivalText: '現着致しました。', hasCommute: true },
  { id: 'storeB', defaultLabel: '名東本通店', arrivalText: 'ただいま、名東本通店に到着しました。', hasCommute: false },
]
const OPERATION_STORES = [
  { id: 'storeB', defaultLabel: '名東本通店', description: '本日の配置先を選択', parkingLayout: 'meito' },
  { id: 'storeA', defaultLabel: '杉栄店', description: '本日の配置先を選択', parkingLayout: 'sugie' },
]
const DEFAULT_SETTINGS = { storeLabels: { storeA: '杉栄店', storeB: '名東本通店' } }
const MEITO_SPOT_COLUMNS = [
  ['1', '2', '3', '4', '5', '6', '7', '8'],
  ['21', '20', '19', '18', '17', '16', '15', '14', '13', '12', '10', '9'],
]
const SUGIE_SPOT_COLUMNS = [
  ['15', '14', '13', '12', '10', '9', '8', '7', '6', '5', '4', '3', '2', '1'],
  ['16', '17', '18', '19', '20', '21', '23'],
]
const SUGIE_SPOTS = [
  ['15', 1, 1], ['14', 1, 2], ['13', 1, 3], ['12', 1, 4], ['10', 1, 5], ['9', 1, 6], ['8', 1, 7], ['7', 1, 8],
  ['16', 3, 4], ['17', 3, 5], ['18', 3, 6], ['19', 4, 6], ['20', 5, 6], ['21', 6, 6], ['23', 7, 6],
  ['6', 2, 8], ['5', 3, 8], ['4', 4, 8], ['3', 5, 8], ['2', 6, 8], ['1', 8, 8],
].map(([spot, column, row]) => ({ spot, column, row }))
const PARKING_LAYOUTS = {
  meito: { id: 'meito', label: '名東本通店の配置', quickColumns: MEITO_SPOT_COLUMNS },
  sugie: { id: 'sugie', label: '杉栄店の配置', quickColumns: SUGIE_SPOT_COLUMNS, spots: SUGIE_SPOTS },
}
const STATUS = {
  parking: { label: '駐車中', tone: 'parking' },
  issued: { label: '証明書発行済み', tone: 'issued' },
  settled: { label: '精算済み', tone: 'settled' },
}

function getDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDateLabel(date = new Date()) {
  const weekdays = ['日', '月', '火', '水', '木', '金', '土']
  return `${date.getMonth() + 1}/${date.getDate()}（${weekdays[date.getDay()]}）`
}

function formatTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function formatDateTimeInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 19)
}

function parseDateTimeInput(value) {
  return value ? new Date(value).toISOString() : null
}

function resolveEditedDateTimeInput(value, originalValue) {
  if (value === formatDateTimeInput(originalValue)) return originalValue || null
  return parseDateTimeInput(value)
}

function getEntryTimeError(value, now = Date.now()) {
  const timestamp = value ? new Date(value).getTime() : NaN
  if (!Number.isFinite(timestamp)) return '入庫時間を入力してください。'
  if (timestamp > now) return '入庫時間は現在以前の時刻にしてください。'
  return ''
}

function getElapsedSeconds(record, now = Date.now()) {
  const started = new Date(record.startedAt).getTime()
  const ended = record.issuedAt ? new Date(record.issuedAt).getTime() : now
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return 0
  return Math.max(0, Math.floor((ended - started) / 1000))
}

function getSettlementDelayMinutes(record) {
  const from = new Date(record.issuedAt || record.startedAt).getTime()
  const settled = new Date(record.settledAt).getTime()
  if (!Number.isFinite(from) || !Number.isFinite(settled)) return null
  return Math.max(0, Math.floor((settled - from) / 60000))
}

function formatDuration(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0)
  return `${String(Math.floor(safeSeconds / 60)).padStart(2, '0')}:${String(safeSeconds % 60).padStart(2, '0')}`
}

function getNotes(record) {
  return [...(record.notePresets || []), record.memo?.trim()].filter(Boolean).join('、')
}

function getReportNoteLines(record) {
  const notes = [
    ...(record.notePresets || []),
    record.memo?.trim(),
  ].filter(Boolean)
  return notes.map((note, index) => index === 0 ? `＊${note}` : note)
}

function makeId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function normalizeSpot(value) {
  const spot = String(value ?? '').trim()
  return spot || null
}

function loadTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function applyTheme(theme) {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121318' : '#0b285c')
}

function normalizeReportFlags(flags) {
  return REPORT_FLAGS.reduce((result, flag) => ({ ...result, [flag.id]: Boolean(flags?.[flag.id]) }), {})
}

function formatSpotLabel(value, fallback = '番号未入力') {
  const spot = normalizeSpot(value)
  if (!spot) return fallback
  return /^\d+$/.test(spot) ? `${spot}番` : spot
}

function getRecordSpot(record) {
  return normalizeSpot(record.spot)
}

function getRecordSpotLabel(record) {
  const spot = getRecordSpot(record)
  if (spot) return formatSpotLabel(spot)
  return record.unknownLabel ? `番号未入力 #${record.unknownLabel}` : '番号未入力'
}

function withReportMemo(lines, record) {
  const memo = record.reportMemo?.trim()
  return memo ? [...lines, '', memo].join('\n') : lines.join('\n')
}

function getReportInputSignature(records) {
  return JSON.stringify(records.map(({ lineReportedAt, ...record }) => record))
}

function buildDetailedReportText(record, storeLabel) {
  const reportType = record.reportType || 'normal'
  const spotLine = `駐車位置番号:${formatSpotLabel(getRecordSpot(record), '番号未入力')}`
  const issueTime = formatTime(record.issuedAt || record.startedAt)
  const settleLine = record.settledAt ? `${formatTime(record.settledAt)}…精算` : '精算時間不明'
  const delayMinutes = getSettlementDelayMinutes(record)
  const delayNote = delayMinutes !== null && delayMinutes >= 9 ? '※9分以上経過しているため問題なく精算できております。' : ''
  const flags = normalizeReportFlags(record.reportFlags)

  if (reportType === 'issuanceDefect') {
    const issueDetail = flags.issuanceFailedOnce || reportType === 'issuanceDefect' ? '証明書発行済(1度発行不可)' : '証明書発行済'
    return withReportMemo([
      `【${storeLabel}】`,
      'お疲れ様です。',
      '1分30秒以内の件、発行不具合のケースです。',
      '',
      spotLine,
      record.issuedAt ? `駐車→証明書発行${getElapsedSeconds(record)}秒` : '駐車→証明書発行できず',
      '',
      `${issueTime}…${issueDetail}`,
      settleLine,
      '',
      delayMinutes !== null && delayMinutes > 0 ? `${delayMinutes}分` : '',
    ].filter((line, index, lines) => line || (index > 0 && lines[index - 1])), record)
  }

  if (reportType === 'serviceTicket') {
    return withReportMemo([
      `【${storeLabel}】`,
      'お疲れ様です。',
      '駐車証明未発行ですが、店内でサービス券を受け取られていたため問題なく精算完了しております。',
      '',
      spotLine,
      '',
      `${formatTime(record.startedAt)}…駐車証明未発行`,
      settleLine,
      delayNote,
    ].filter((line, index, lines) => line || (index > 0 && lines[index - 1])), record)
  }

  if (reportType === 'custom') {
    return [
      `【${storeLabel}】`,
      'お疲れ様です。',
      record.reportMemo?.trim() || '補足報告です。',
      '',
      spotLine,
      '',
      `${issueTime}…${record.issuedAt ? '証明書発行済' : '駐車証明未発行'}`,
      settleLine,
    ].join('\n')
  }

  const header = reportType === 'entryMisoperation' ? '入店時誤操作のお客様です。' : '入店時駐車証明未発行のお客様です。'
  const details = []
  if (flags.misoperationOnce) details.push('駐車証明と精算の誤操作(1度のみ)')
  if (record.issuedAt || flags.certificateIssued) details.push('駐車証明発行済')
  if (details.length === 0) details.push(record.issuedAt ? '駐車証明発行済' : '駐車証明未発行')
  return withReportMemo([
    `【${storeLabel}】`,
    'お疲れ様です。',
    header,
    '精算完了しております。念のためご報告させていただきます。',
    '',
    spotLine,
    '',
    `${issueTime}…${details.join('、')}`,
    settleLine,
    '',
    delayNote,
  ].filter((line, index, lines) => line || (index > 0 && lines[index - 1])), record)
}

function normalizeRecord(record) {
  const spot = normalizeSpot(record.spot)
  return {
    ...record,
    spot,
    startedSpot: normalizeSpot(record.startedSpot) || spot,
    unknownLabel: record.unknownLabel || null,
    spotConfirmedAt: record.spotConfirmedAt || null,
    spotSource: record.spotSource || (spot ? 'legacy' : 'unknown'),
    notePresets: Array.isArray(record.notePresets) ? record.notePresets : [],
    memo: record.memo || '',
    exitCompletedAt: record.exitCompletedAt || (record.status === 'settled' ? record.settledAt || null : null),
    lineReportedAt: record.lineReportedAt || null,
    reportType: REPORT_TYPES.some((type) => type.id === record.reportType) ? record.reportType : 'normal',
    reportFlags: normalizeReportFlags(record.reportFlags),
    reportMemo: record.reportMemo || '',
  }
}

function loadRecords(dateKey) {
  try {
    const value = localStorage.getItem(`${STORAGE_PREFIX}${dateKey}`)
    const parsed = value ? JSON.parse(value) : []
    return Array.isArray(parsed) ? parsed.map(normalizeRecord) : []
  } catch {
    return []
  }
}

function readStoredSettings() {
  try {
    const value = localStorage.getItem(SETTINGS_STORAGE_KEY)
    return value ? JSON.parse(value) : {}
  } catch {
    return {}
  }
}

function normalizedStoreLabel(value) {
  return String(value || '').replace(/\s/g, '').replace(/店$/, '')
}

function hasLegacySwappedStoreLabels(storeLabels = {}) {
  return normalizedStoreLabel(storeLabels.storeA) === '名東本通' && normalizedStoreLabel(storeLabels.storeB) === '杉栄'
}

function swapStoreId(storeId) {
  if (storeId === 'storeA') return 'storeB'
  if (storeId === 'storeB') return 'storeA'
  return storeId
}

function normalizeSettings(parsed = {}) {
  const storedLabels = parsed.storeLabels || {}
  const legacyStoreOrder = hasLegacySwappedStoreLabels(storedLabels)
  const storeALabel = storedLabels.storeA === '店舗A' ? DEFAULT_SETTINGS.storeLabels.storeA : storedLabels.storeA
  const storeBLabel = storedLabels.storeB === '店舗B' ? DEFAULT_SETTINGS.storeLabels.storeB : storedLabels.storeB
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    storeLabels: legacyStoreOrder
      ? DEFAULT_SETTINGS.storeLabels
      : { ...DEFAULT_SETTINGS.storeLabels, ...storedLabels, ...(storeALabel ? { storeA: storeALabel } : {}), ...(storeBLabel ? { storeB: storeBLabel } : {}) },
  }
}

function loadSettings() {
  try {
    return normalizeSettings(readStoredSettings())
  } catch {
    return DEFAULT_SETTINGS
  }
}

function createDefaultWorkSchedule() {
  return {
    ...Object.fromEntries(WORK_CHECKPOINTS.map(({ key }) => [key, null])),
    parkingTickets: '20',
    returnedTickets: '1',
    distributedTickets: '1',
    finishMemo: '',
    extraMessage: '',
  }
}

function createDefaultWorkReport() {
  const createStore = () => ({
    arrivalAt: null,
    inspectionMode: '',
    inspectionSeconds: '',
    settlementSeconds: '',
    commute: '車',
    restartStartedAt: null,
    restartBeforeSeconds: '',
    restartAfterSeconds: '',
    qrMinutes: '',
    creditMinutes: '',
    restartCompletedAt: null,
    restartNote: '',
    greetingAt: null,
    serviceTickets: '20',
    schedule: createDefaultWorkSchedule(),
  })
  return {
    version: 2,
    activeStoreId: null,
    stores: Object.fromEntries(WORK_STORES.map(({ id }) => [id, createStore()])),
  }
}

function loadWorkReport(dateKey) {
  const defaults = createDefaultWorkReport()
  if (IS_LIQUID_GLASS_DEMO) defaults.activeStoreId = 'storeB'
  try {
    const value = localStorage.getItem(`${WORK_STORAGE_PREFIX}${dateKey}`)
    const parsed = value ? JSON.parse(value) : {}
    const legacyStoreOrder = hasLegacySwappedStoreLabels(readStoredSettings().storeLabels)
    const parsedStores = Object.values(parsed.stores || {})
    const storedStores = parsed.stores || {}
    const hasNamedStores = Object.hasOwn(storedStores, 'storeA') || Object.hasOwn(storedStores, 'storeB')
    const migratedStores = legacyStoreOrder
      ? { storeA: storedStores.storeB || (!hasNamedStores && parsedStores[1]) || {}, storeB: storedStores.storeA || (!hasNamedStores && parsedStores[0]) || {} }
      : storedStores
    const { schedule: legacySchedule, ...storedReport } = parsed
    const report = {
      ...defaults,
      ...storedReport,
      version: 2,
      // 旧バージョンでは storeA/storeB の店舗割り当てが現在と逆だった。
      // 店舗名の移行と同時に、稼働中店舗も入れ替えて表示とマップを一致させる。
      activeStoreId: OPERATION_STORES.some(({ id }) => id === parsed.activeStoreId)
        ? (legacyStoreOrder ? swapStoreId(parsed.activeStoreId) : parsed.activeStoreId)
        : defaults.activeStoreId,
      stores: Object.fromEntries(WORK_STORES.map(({ id }, index) => {
        const store = migratedStores[id] || (!hasNamedStores && parsedStores[index]) || {}
        // 旧版の勤務時間・券数は当時のstoreB宛て。古い店舗の
        // 割り当てにも合わせ、18時の終了を夕方休憩へ読み替えない。
        return [id, {
          ...defaults.stores[id],
          ...store,
          schedule: { ...createDefaultWorkSchedule(), ...(id === (legacyStoreOrder ? 'storeA' : 'storeB') ? legacySchedule : {}), ...store.schedule },
        }]
      })),
    }
    Object.values(report.stores).forEach((store) => {
      if (!COMMUTE_OPTIONS.includes(store.commute)) store.commute = '車'
    })
    return report
  } catch {
    return defaults
  }
}

function getRestartRule() {
  return { id: 'daily', required: true, label: '毎朝8:30に秒数確認・画面上の再起動（土日祝も毎回）' }
}

function shouldRestartForStore(rule) {
  return rule.required
}

function workValue(value) {
  return value === '' || value === null || value === undefined ? '—' : value
}

function joinWorkSections(sections) {
  return sections.filter(Boolean).join('\n\n-----\n\n')
}

function buildWorkLineText(report, storeConfigs) {
  const sections = []
  const storeConfig = storeConfigs.find((config) => config.id === report.activeStoreId)
  if (!storeConfig) return '勤務先を選択してください。'
  const store = report.stores[storeConfig.id]
  const schedule = store.schedule
  const storeHeading = `【${storeConfig.label}】`

  if (store.arrivalAt || store.restartStartedAt) {
    const inspectionLines = store.inspectionMode ? [
      store.inspectionMode === 'vehicle' ? '車両ありで確認' : storeConfig.id === 'storeA' ? '車両なし・鉄板なし（スタート画面のみ）' : '車両なし・鉄板で確認',
      `スタート画面...${workValue(store.inspectionSeconds)}秒`,
      ...(store.inspectionMode === 'noVehicle' && storeConfig.id === 'storeA' ? [] : [`精算後の画面...${workValue(store.settlementSeconds)}秒`]),
    ] : [`初期点検...${workValue(store.inspectionSeconds)}秒`]
    sections.push([storeHeading, '', storeConfig.arrivalText, '', ...inspectionLines].join('\n'))
  }

  if (store.restartCompletedAt) {
    sections.push([
      storeHeading,
      `再起動前...${workValue(store.restartBeforeSeconds)}秒`,
      `再起動後...${workValue(store.restartAfterSeconds)}秒`,
      `QRリーダー...${workValue(store.qrMinutes)}分`,
      `クレカ立ち上がり...${workValue(store.creditMinutes)}分`,
      '',
      '問題なく復旧しました。',
      store.restartNote.trim(),
    ].join('\n'))
  }

  if (schedule.extraMessage.trim()) sections.push(schedule.extraMessage.trim())

  if (store.greetingAt) {
    sections.push([
      storeHeading,
      '店舗様へのご挨拶完了',
      '本日もよろしくお願いいたします。',
      `サービス券　預かり${workValue(store.serviceTickets)}枚`,
    ].join('\n'))
  }

  WORK_CHECKPOINTS.filter(({ key }) => key !== 'endedAt').forEach(({ key }) => {
    if (!schedule[key]) return
    const time = formatTime(schedule[key])
    const isBreak = key === 'breakAt' || key === 'eveningBreakAt'
    sections.push([
      storeHeading,
      isBreak ? `${time}になりましたので` : `${time}配置つきました。`,
      isBreak ? '配置一時解除します。' : key === 'startedAt' ? '業務開始いたします。' : '業務再開いたします。',
    ].join('\n'))
  })
  if (schedule.endedAt) {
    const finishMemo = schedule.finishMemo.trim()
    sections.push([
      storeHeading,
      `${formatTime(schedule.endedAt)}…配置解除,店舗挨拶完了`,
      '',
      `店舗駐車券預り${workValue(schedule.parkingTickets)}枚`,
      `お客様から駐車券返却 ${workValue(schedule.returnedTickets)}枚`,
      `お客様への配布 ${workValue(schedule.distributedTickets)}枚`,
      '',
      'お疲れ様でした。',
      finishMemo ? `\n${finishMemo}` : '',
    ].join('\n'))
  }

  return sections.length > 0 ? joinWorkSections(sections) : '勤務報告の記録はありません。'
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    textarea.remove()
  }
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function useDialogFocus(onClose) {
  const dialogRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return undefined

    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    const backdrop = dialog.closest('.modal-backdrop')
    const siblings = []
    let branch = backdrop
    while (branch?.parentElement) {
      siblings.push(...[...branch.parentElement.children].filter((element) => element !== branch))
      if (branch.parentElement === document.body) break
      branch = branch.parentElement
    }
    const siblingState = [...new Set(siblings)].map((element) => ({
      element,
      inert: element.inert,
      ariaHidden: element.getAttribute('aria-hidden'),
    }))

    siblingState.forEach(({ element }) => {
      element.inert = true
      element.setAttribute('aria-hidden', 'true')
    })
    document.body.style.overflow = 'hidden'

    const initialFocus = dialog.querySelector('[data-dialog-initial-focus]') || dialog
    initialFocus.focus()

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)]
        .filter((element) => !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true')
      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      siblingState.forEach(({ element, inert, ariaHidden }) => {
        element.inert = inert
        if (ariaHidden === null) element.removeAttribute('aria-hidden')
        else element.setAttribute('aria-hidden', ariaHidden)
      })
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [])

  return dialogRef
}

function TutorialModal({ welcome = false, onStart, onClose, parkingLayout, storeLabel }) {
  const dialogRef = useDialogFocus(onClose)
  if (welcome) return <TutorialWelcome dialogRef={dialogRef} onStart={onStart} onClose={onClose} />
  return <Tutorial dialogRef={dialogRef} onClose={onClose} parkingLayout={parkingLayout} storeLabel={storeLabel} ParkingGrid={ParkingGrid} />
}

function Icon({ name, size = 20 }) {
  const paths = {
    clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
    check: <><path d="m5 12.5 4.2 4.2L19 7" /></>,
    edit: <><path d="M4 20h4l10.8-10.8a2.1 2.1 0 0 0-3-3L5 17v3Z" /><path d="m14.5 7.5 3 3" /></>,
    trash: <><path d="M4 7h16" /><path d="M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></>,
    copy: <><rect x="8" y="8" width="10" height="11" rx="1.5" /><path d="M6 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h7A1.5 1.5 0 0 1 13.5 5v1" /></>,
    note: <><path d="M5 3.5h10l3 3V20H5z" /><path d="M15 3.5V7h3M8 11h7M8 14.5h7M8 18h4" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    refresh: <><path d="M20 11a8 8 0 0 0-14.8-4L3 10" /><path d="M3 5v5h5M4 13a8 8 0 0 0 14.8 4L21 14" /><path d="M21 19v-5h-5" /></>,
    arrow: <path d="m9 18 6-6-6-6" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M10 3h4l.6 2.2 1.5.9 2.2-.6 2 3.5-1.6 1.6v1.8l1.6 1.6-2 3.5-2.2-.6-1.5.9-.6 2.2h-4l-.6-2.2-1.5-.9-2.2.6-2-3.5 1.6-1.6v-1.8L3.7 9l2-3.5 2.2.6 1.5-.9z" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
    moon: <path d="M20.5 15.3A8.5 8.5 0 0 1 8.7 3.5 8.5 8.5 0 1 0 20.5 15.3Z" />,
  }
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function NavigationTab({ tab, activeView, onSelect, mobile = false }) {
  const iconName = { record: 'note', issued: 'check', history: 'clock' }[tab.id]
  return <button type="button" className={`${activeView === tab.id ? 'active ' : ''}${mobile ? 'mobile-tab' : ''}`} onClick={() => onSelect(tab.id)} aria-current={activeView === tab.id ? 'page' : undefined}>
    {mobile && <Icon name={iconName} size={18} />}
    <span>{mobile ? tab.mobileLabel || tab.label : tab.label}</span>
    {tab.count > 0 && <span className={mobile ? 'mobile-tab-count' : 'tab-count'}>{tab.count}</span>}
  </button>
}

function HandedNavigation({ side, targetSide, targetText, tabs, activeView, onSelect, onMove }) {
  const selectedIndex = tabs.findIndex((tab) => tab.id === activeView)
  const moveLeft = side === 'right'
  const targetLabel = targetText || (targetSide ? `${PANE_LABELS[targetSide]}の画面を切り替え` : '画面を切り替え')
  return <nav className="mobile-bottom-nav handed-dock" data-dock-side={side} aria-label="主要メニュー" aria-describedby="handed-navigation-target">
    <div className="handed-dock-surface">
      <span className="handed-dock-target" id="handed-navigation-target" aria-live="polite" aria-atomic="true">{targetLabel}</span>
      <div className="handed-dock-controls">
        {GlassTabStrip ? <GlassTabStrip mobile tabs={tabs} value={activeView} onSelect={onSelect} /> : <div className="handed-dock-tabs" style={{ '--selected-index': Math.max(0, selectedIndex) }}>
          <span className={`handed-tab-indicator${selectedIndex < 0 ? ' is-hidden' : ''}`} aria-hidden="true"><span /></span>
          {tabs.map((tab) => <NavigationTab key={tab.id} tab={tab} activeView={activeView} onSelect={onSelect} mobile />)}
        </div>}
        <button type="button" className="handed-dock-move" onClick={onMove} aria-label={`タブを${moveLeft ? '左' : '右'}に寄せる`} title={`${moveLeft ? '左手' : '右手'}用に移動`}>
          <span className="handed-dock-arrow"><Icon name="arrow" size={21} /></span><span>{moveLeft ? '左へ' : '右へ'}</span>
        </button>
      </div>
    </div>
  </nav>
}

function StatusBadge({ status, children }) {
  const meta = STATUS[status] || STATUS.parking
  return <span className={`status-badge ${meta.tone}`}>{children || meta.label}</span>
}

function EmptyState({ title, detail }) {
  return <div className="empty-state"><div className="empty-icon"><Icon name="clock" size={24} /></div><strong>{title}</strong><span>{detail}</span></div>
}

function WorkNumberField({ label, value, suffix, onChange }) {
  return <label className="work-field"><span>{label}</span><div><input type="number" min="0" inputMode="numeric" value={value} onChange={(event) => onChange(event.target.value)} placeholder="—" /><small>{suffix}</small></div></label>
}

function ConfirmActionDialog({ title, detail, confirmLabel, danger = false, onConfirm, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="edit-modal confirm-action-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-action-title" tabIndex="-1">
      <div className="modal-heading"><div><span className="eyebrow">勤務時間の記録</span><h2 id="confirm-action-title">{title}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">{detail}</p>
      <div className="sheet-footer"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="button" className={danger ? 'delete-all-confirm-button' : 'primary-button'} onClick={onConfirm}>{confirmLabel}</button></div>
    </section>
  </div>
}

function WorkStoreCard({ config, data, onPatch, onNotify }) {
  const hasArrival = Boolean(data.arrivalAt)
  const hasRestartStarted = Boolean(data.restartStartedAt)
  const hasRestartCompleted = Boolean(data.restartCompletedAt)
  const markArrival = () => {
    if (hasArrival) return
    onPatch({ arrivalAt: new Date().toISOString() })
    onNotify(`${config.label}の到着を記録しました`)
  }
  const markRestartStart = () => {
    if (!hasArrival || hasRestartStarted) return
    onPatch({ restartStartedAt: new Date().toISOString() })
    onNotify(`${config.label}の再起動開始を記録しました`)
  }
  const markRestartComplete = () => {
    if (!hasRestartStarted || hasRestartCompleted) return
    onPatch({ restartCompletedAt: new Date().toISOString() })
    onNotify(`${config.label}の復旧結果を記録しました`)
  }
  const markGreeting = () => {
    if (!hasArrival || data.greetingAt) return
    onPatch({ greetingAt: new Date().toISOString() })
    onNotify('店舗挨拶を記録しました')
  }

  return <article className={`work-store-card ${hasArrival ? 'is-started' : ''}`}>
    <div className="work-card-heading"><div><div><h2>{config.label}</h2><span>8:30 朝の点検 · {hasArrival ? `到着 ${formatTime(data.arrivalAt)}` : '未到着'}</span></div></div><StatusBadge status={hasArrival ? 'settled' : 'parking'}>{hasArrival ? '到着済み' : '待機中'}</StatusBadge></div>
    <button type="button" className={`work-main-button ${hasArrival ? 'completed' : ''}`} disabled={hasArrival} onClick={markArrival}>{hasArrival ? <><Icon name="check" size={19} />到着を記録済み</> : <><Icon name="plus" size={19} />{config.label}に到着</>}</button>
    {hasArrival && <div className="work-details">
      <div className="work-choice work-inspection-choice"><span>点検方法</span><div>
        <button type="button" className={data.inspectionMode === 'vehicle' ? 'selected' : ''} aria-pressed={data.inspectionMode === 'vehicle'} onClick={() => onPatch({ inspectionMode: 'vehicle' })}>車両あり</button>
        <button type="button" className={data.inspectionMode === 'noVehicle' ? 'selected' : ''} aria-pressed={data.inspectionMode === 'noVehicle'} onClick={() => onPatch({ inspectionMode: 'noVehicle' })}>{config.id === 'storeA' ? '車両なし（画面のみ）' : '車両なし（鉄板）'}</button>
      </div></div>
      <p className="work-muted work-inspection-help">{!data.inspectionMode ? '点検方法を選び、画面の秒数を入力してください。' : data.inspectionMode === 'noVehicle' && config.id === 'storeA' ? '杉栄店は鉄板がないため、スタート画面のみ確認します。' : data.inspectionMode === 'noVehicle' ? '鉄板を使い、スタート画面と精算後の画面を確認します。' : '車両のスタート画面と精算後の画面を確認します。'}</p>
      <div className="work-detail-grid">
        <WorkNumberField label="スタート画面" value={data.inspectionSeconds} suffix="秒" onChange={(value) => onPatch({ inspectionSeconds: value })} />
        {data.inspectionMode && !(data.inspectionMode === 'noVehicle' && config.id === 'storeA') && <WorkNumberField label="精算後の画面" value={data.settlementSeconds} suffix="秒" onChange={(value) => onPatch({ settlementSeconds: value })} />}
        {config.hasCommute && <div className="work-choice"><span>移動手段</span><div>{COMMUTE_OPTIONS.map((choice) => <button key={choice} type="button" className={data.commute === choice ? 'selected' : ''} onClick={() => onPatch({ commute: choice })}>{choice}</button>)}</div></div>}
      </div>
      <section className={`work-restart ${hasRestartCompleted ? 'complete' : ''}`}>
        <div className="work-subheading"><strong>画面上の再起動</strong><span>毎朝・秒数にかかわらず実施</span></div>
          <button type="button" className="secondary-button work-wide-button" disabled={!hasArrival || hasRestartStarted} onClick={markRestartStart}>{hasRestartStarted ? '再起動開始を記録済み' : '再起動開始を記録'}</button>
          {hasRestartStarted && <><div className="work-restart-fields"><WorkNumberField label="再起動前" value={data.restartBeforeSeconds} suffix="秒" onChange={(value) => onPatch({ restartBeforeSeconds: value })} /><WorkNumberField label="再起動後" value={data.restartAfterSeconds} suffix="秒" onChange={(value) => onPatch({ restartAfterSeconds: value })} /><WorkNumberField label="QRリーダー" value={data.qrMinutes} suffix="分" onChange={(value) => onPatch({ qrMinutes: value })} /><WorkNumberField label="クレカ立ち上がり" value={data.creditMinutes} suffix="分" onChange={(value) => onPatch({ creditMinutes: value })} /><button type="button" className="primary-button work-wide-button" disabled={hasRestartCompleted} onClick={markRestartComplete}>{hasRestartCompleted ? <><Icon name="check" size={19} />復旧結果を記録済み</> : '復旧結果を記録'}</button></div><div className="work-message-options"><span>再起動後の一言（任意）</span><div>{RESTART_MESSAGES.map((message) => <button key={message} type="button" className={data.restartNote === message ? 'selected' : ''} onClick={() => onPatch({ restartNote: message })}>{message}</button>)}</div><input className="text-input" value={data.restartNote} onChange={(event) => onPatch({ restartNote: event.target.value })} placeholder="自由入力もできます" /></div></>}
      </section>
      <section className="work-greeting"><div className="work-subheading"><strong>店舗挨拶・サービス券</strong><span>{data.greetingAt ? `完了 ${formatTime(data.greetingAt)}` : '未完了'}</span></div><button type="button" className="secondary-button work-wide-button" disabled={Boolean(data.greetingAt)} onClick={markGreeting}>{data.greetingAt ? '店舗挨拶を記録済み' : '店舗挨拶を記録'}</button>{data.greetingAt && <WorkNumberField label="サービス券預かり" value={data.serviceTickets} suffix="枚" onChange={(value) => onPatch({ serviceTickets: value })} />}</section>
    </div>}
  </article>
}

function WorkScheduleCard({ schedule, onPatch, onNotify }) {
  const [pendingAction, setPendingAction] = useState(null)
  const items = WORK_CHECKPOINTS
  const changeTime = (key, value) => {
    if (!/^\d{2}:\d{2}$/.test(value)) return
    const [hours, minutes] = value.split(':').map(Number)
    if (hours > 23 || minutes > 59) return
    const timestamp = new Date(schedule[key])
    timestamp.setHours(hours, minutes, 0, 0)
    onPatch({ [key]: timestamp.toISOString() })
  }
  const applyAction = (item, action) => {
    if (action === 'remove') {
      onPatch({ [item.key]: null })
      onNotify(`${item.label}の記録を取り消しました`)
    } else {
      onPatch({ [item.key]: new Date().toISOString() })
      onNotify(`${item.label}を記録しました`)
    }
    setPendingAction(null)
  }
  const mark = (item) => {
    if (schedule[item.key]) {
      setPendingAction({
        item,
        action: 'remove',
        title: `${item.label}を取り消しますか？`,
        detail: '記録した時刻が削除され、勤務報告にも含まれなくなります。',
        confirmLabel: '記録を取り消す',
        danger: true,
      })
      return
    }

    const itemIndex = items.findIndex(({ key }) => key === item.key)
    const missingPrevious = items.slice(0, itemIndex).filter(({ key }) => !schedule[key])
    if (missingPrevious.length > 0) {
      const missingLabels = missingPrevious.map(({ label }) => label).join('、')
      setPendingAction({
        item,
        action: 'record',
        title: `${item.label}を先に記録しますか？`,
        detail: `${missingLabels}が未記録です。順番を確認してから進めてください。`,
        confirmLabel: 'このまま記録',
        danger: false,
      })
      return
    }

    applyAction(item, 'record')
  }
  return <>
    <article className="work-schedule-card">
      <div className="section-heading work-heading"><div><h2>勤務時間</h2><p>予定は10〜12時・15〜18時・19〜21時。ボタンを押した時刻で記録し、時刻欄で修正できます。</p></div></div>
      <div className="work-schedule-grid">{items.map((item) => <div key={item.key} className="work-checkpoint">
        <button type="button" className={`work-schedule-button ${schedule[item.key] ? 'completed' : ''}`} onClick={() => mark(item)} aria-label={schedule[item.key] ? `${item.label}の記録を取り消す` : item.label}>
          <span>{schedule[item.key] ? <Icon name="check" size={19} /> : <span className="schedule-time">{item.time}</span>}</span>
          <strong>{item.title}{schedule[item.key] ? ' 済' : ''}</strong>
          <small>{schedule[item.key] ? '記録済み・タップで取り消し' : item.detail}</small>
        </button>
        {schedule[item.key] && <label className="work-report-time"><span>報告時刻</span><input type="time" aria-label={`${item.title}の報告時刻`} value={formatTime(schedule[item.key])} onChange={(event) => changeTime(item.key, event.target.value)} /></label>}
      </div>)}</div>
      <p className="work-muted work-break-help">休憩がずれる場合はオープンチャットで森川さんに相談。返答がなければ予定どおりに配置します。</p>
      <div className="work-counts"><WorkNumberField label="店舗駐車券預り" value={schedule.parkingTickets} suffix="枚" onChange={(value) => onPatch({ parkingTickets: value })} /><WorkNumberField label="お客様から返却" value={schedule.returnedTickets} suffix="枚" onChange={(value) => onPatch({ returnedTickets: value })} /><WorkNumberField label="お客様へ配布" value={schedule.distributedTickets} suffix="枚" onChange={(value) => onPatch({ distributedTickets: value })} /></div>
      <div className="work-message-options work-general-message"><span>途中の報告（任意）</span><div>{COMMON_WORK_MESSAGES.map((message) => <button key={message} type="button" className={schedule.extraMessage === message ? 'selected' : ''} onClick={() => onPatch({ extraMessage: message })}>{message}</button>)}</div><input className="text-input" aria-label="途中の報告" value={schedule.extraMessage} onChange={(event) => onPatch({ extraMessage: event.target.value })} placeholder="自由入力もできます" /></div>
      <label className="field-label work-memo-label" htmlFor="work-finish-memo">終了時の補足（任意）</label><textarea id="work-finish-memo" className="text-input memo-input" value={schedule.finishMemo} onChange={(event) => onPatch({ finishMemo: event.target.value })} rows="2" placeholder="例：相談のうえ夕方休憩を18:15〜19:15に変更" />
    </article>
    {pendingAction && <ConfirmActionDialog title={pendingAction.title} detail={pendingAction.detail} confirmLabel={pendingAction.confirmLabel} danger={pendingAction.danger} onConfirm={() => applyAction(pendingAction.item, pendingAction.action)} onClose={() => setPendingAction(null)} />}
  </>
}

function WorkReportView({ report, storeConfigs, restartRule, lineText, onStorePatch, onSchedulePatch, onNotify, onGenerate, onCopy }) {
  const config = storeConfigs.find(({ id }) => id === report.activeStoreId)
  if (!config) return null
  const store = report.stores[config.id]
  return <section className="view-section" aria-labelledby="work-heading">
    <div className="section-heading"><div><h1 id="work-heading">勤務報告</h1><p>{config.label}の到着・点検・配置・休憩・終了を記録します。</p></div><span className="section-count restart-day-label">毎朝再起動</span></div>
    <div className="work-rule-banner restart"><span className="tip-icon">!</span><span><strong>{restartRule.label}</strong><br />各店舗1名配置 · 10:00〜12:00 ／ 15:00〜18:00 ／ 19:00〜21:00</span></div>
    <WorkStoreCard key={`store-${config.id}`} config={config} data={store} onPatch={(patch) => onStorePatch(config.id, patch)} onNotify={onNotify} />
    <WorkScheduleCard key={`schedule-${config.id}`} schedule={store.schedule} onPatch={onSchedulePatch} onNotify={onNotify} />
    <div className="line-tools work-line-tools"><div><strong>勤務報告を作成</strong><span>{config.label}で記録した内容だけをまとめます。</span></div><button type="button" className="line-button" onClick={onGenerate}><span className="line-mark">LINE</span>報告文を生成</button></div>
    {lineText && <div className="line-output work-line-output"><div className="line-output-heading"><strong>生成された勤務報告</strong><button type="button" className="copy-button" onClick={onCopy}><Icon name="copy" size={17} />コピー</button></div><textarea readOnly value={lineText} aria-label="勤務報告用テキスト" /></div>}
  </section>
}

function StoreChoiceButton({ option, onSelect, current = false, compact = false }) {
  return <button type="button" className={`store-choice-button ${current ? 'selected' : ''} ${compact ? 'compact' : ''}`} onClick={() => onSelect(option.id)} aria-label={`${option.label}${current ? '・選択中' : 'で本日の稼働を開始'}`}>
    <span className="store-choice-mark"><span className="brand-dot" /></span>
    <span className="store-choice-copy"><strong>{option.label}</strong><small>{current ? '本日の選択店舗' : option.description}</small></span>
    <span className="store-choice-action">{current ? '選択中' : 'この店舗で開始'}<Icon name="arrow" size={19} /></span>
  </button>
}

function StoreStartView({ dateLabel, options, onSelect }) {
  return <section className="store-start-view" aria-labelledby="store-start-heading">
    <div className="store-start-intro"><div className="store-start-symbol"><span className="brand-dot" /></div><p className="store-start-date">本日 {dateLabel}</p><h1 id="store-start-heading">今日の店舗を選択</h1><p>店舗を選ぶと、その日の記録を開始します。駐車証明の報告文にも選択した店舗名が反映されます。</p></div>
    <div className="store-choice-list">{options.map((option) => <StoreChoiceButton key={option.id} option={option} onSelect={onSelect} />)}</div>
    <div className="store-start-note"><Icon name="note" size={18} /><span>選択内容と記録は、この端末の日付ごとに保存されます。勤務先が変わる日は、開始前に選び直してください。</span></div>
  </section>
}

function StoreSwitchSheet({ options, currentStoreId, onSelect, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="bottom-sheet store-switch-sheet" role="dialog" aria-modal="true" aria-labelledby="store-switch-title" tabIndex="-1">
      <div className="sheet-handle" />
      <div className="sheet-heading"><div><span className="eyebrow">本日の稼働店舗</span><h2 id="store-switch-title">店舗を変更</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">店舗を変更すると、この日の駐車記録・生成文の店舗名にも反映されます。</p>
      <div className="store-choice-list compact">{options.map((option) => <StoreChoiceButton key={option.id} option={option} current={option.id === currentStoreId} compact onSelect={onSelect} />)}</div>
    </section>
  </div>
}

function SettingsSheet({ settings, onSave, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  const [form, setForm] = useState({
    storeA: settings.storeLabels.storeA,
    storeB: settings.storeLabels.storeB,
  })
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const submit = (event) => {
    event.preventDefault()
    onSave({ storeLabels: { storeA: form.storeA.trim() || '杉栄店', storeB: form.storeB.trim() || '名東本通店' } })
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-sheet-title" tabIndex="-1">
      <div className="sheet-handle" />
      <div className="sheet-heading"><div><span className="eyebrow">端末内に保存</span><h2 id="settings-sheet-title">店舗名設定</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">店舗名は公開ページやコードには保存されず、この端末のブラウザ内だけに保存されます。</p>
      <form onSubmit={submit}>
        <div className="form-grid"><label className="field-label">杉栄店の表示名<input data-dialog-initial-focus className="text-input" type="text" value={form.storeA} onChange={(event) => update('storeA', event.target.value)} placeholder="例：杉栄店" /></label><label className="field-label">名東本通店の表示名<input className="text-input" type="text" value={form.storeB} onChange={(event) => update('storeB', event.target.value)} placeholder="例：名東本通店" /></label></div>
        <div className="sheet-footer"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="submit" className="primary-button">店舗名を保存</button></div>
      </form>
    </section>
  </div>
}

function RecordRow({ record, now, action, actionLabel, actionTone = 'primary', onNote, onReport, onEdit, onDelete }) {
  const elapsed = getElapsedSeconds(record, now)
  const overLimit = elapsed > 90
  const notes = getNotes(record)
  return <article className={`record-row ${overLimit ? 'is-over-limit' : ''}`}>
    <div className="row-main">
      <div className={`spot-number ${getRecordSpot(record) ? '' : 'unknown'}`}><span>{getRecordSpotLabel(record)}</span></div>
      <div className="row-data">
        <div className="row-topline"><StatusBadge status={record.status} />{record.lineReportedAt && <span className="result-label completed-result">報告済み</span>}{overLimit && <span className="result-label warning">90秒超</span>}</div>
        <div className="metric-line"><span><button type="button" className="entry-time-link" disabled={!onEdit} aria-label={`${getRecordSpotLabel(record)}の入庫時間を修正`} onClick={() => onEdit(record, 'startedAt')}><small>入庫時間</small><time dateTime={record.startedAt}>{formatTime(record.startedAt)}</time>{onEdit && <Icon name="edit" size={13} />}</button></span><span><small>経過</small><strong>{elapsed}秒</strong></span><span><small>証明書発行</small><strong>{formatTime(record.issuedAt)}</strong></span>{record.status !== 'parking' && <span><small>精算</small><strong>{formatTime(record.settledAt)}</strong></span>}</div>
        {notes && <div className="row-note"><Icon name="note" size={15} />{notes}</div>}
      </div>
      {action && <ParkingAction type="button" className={`action-button ${actionTone}`} onClick={() => action(record)}>{actionLabel}</ParkingAction>}
    </div>
    {(onNote || onReport || onEdit || onDelete) && <div className="row-actions">
      {onNote && <button type="button" className="subtle-button" onClick={() => onNote(record)}><Icon name="note" size={16} />メモ</button>}
      {onReport && <button type="button" className="subtle-button" onClick={() => onReport(record)}><Icon name="note" size={16} />報告設定</button>}
      {onEdit && <button type="button" className="subtle-button" onClick={() => onEdit(record)}><Icon name="edit" size={16} />編集</button>}
      {onDelete && <button type="button" className="subtle-button danger" onClick={() => onDelete(record)}><Icon name="trash" size={16} />削除</button>}
    </div>}
  </article>
}

function ParkingSpotButton({ spot, record, onStart, onOpenRecord, className = '', style }) {
  const statusLabel = record ? (record.status === 'parking' ? '対応中' : '待ち') : null
  return <button type="button" style={style} className={`spot-button ${className} ${record?.status === 'parking' ? 'active' : ''} ${record?.status === 'issued' ? 'waiting' : ''}`} onClick={() => record ? onOpenRecord(record) : onStart(spot)} aria-label={`${spot}番${record ? `・${statusLabel}・詳細を開く` : '・新しく記録開始'}`}>
    <strong>{IS_LIQUID_GLASS_DEMO ? String(spot).padStart(2, '0') : spot}</strong>
    {record && <small>{statusLabel}</small>}
    {IS_LIQUID_GLASS_DEMO && <Icon name="arrow" size={18} />}
  </button>
}

function ParkingGrid({ records, layoutId = 'meito', onStart, onOpenRecord }) {
  const occupied = new Map(records.filter((record) => record.status !== 'settled' && getRecordSpot(record)).map((record) => [getRecordSpot(record), record]))
  const layout = PARKING_LAYOUTS[layoutId] || PARKING_LAYOUTS.meito
  if (layout.id === 'sugie') return <div className="sugie-parking-layout" aria-label="杉栄店の駐車位置番号の実際の配置">
    {layout.spots.map(({ spot, column, row }) => <ParkingSpotButton key={spot} spot={spot} record={occupied.get(spot)} onStart={onStart} onOpenRecord={onOpenRecord} style={{ gridColumn: column, gridRow: row }} />)}
  </div>
  return <div className="parking-layout" aria-label="名東本通店の駐車位置番号の実際の配置">
    {layout.quickColumns.map((column, columnIndex) => <div key={columnIndex} className={`parking-column ${columnIndex === 0 ? 'left' : 'right'}`}>
      {column.map((spot) => <ParkingSpotButton key={spot} spot={spot} record={occupied.get(spot)} onStart={onStart} onOpenRecord={onOpenRecord} />)}
    </div>)}
  </div>
}

function SpotConfirmSheet({ record, parkingLayout = 'meito', onConfirm, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  const initialSpot = getRecordSpot(record)
  const [spot, setSpot] = useState(initialSpot || '')
  if (!record) return null
  const hasKnownSpot = Boolean(initialSpot)
  const quickColumns = (PARKING_LAYOUTS[parkingLayout] || PARKING_LAYOUTS.meito).quickColumns
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="bottom-sheet spot-confirm-sheet" role="dialog" aria-modal="true" aria-labelledby="spot-confirm-title" tabIndex="-1">
      <div className="sheet-handle" />
      <div className="sheet-heading"><div><span className="eyebrow">証明書発行と同時に確定</span><h2 id="spot-confirm-title">番号を入力して発行</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">利用者さまに駐車位置番号を確認し、入力してから発行を確定してください。開始時の番号が違っていても修正できます。</p>
      {hasKnownSpot && <p className="spot-confirm-started">開始時の番号：<strong>{formatSpotLabel(initialSpot)}</strong></p>}
      <label className="field-label" htmlFor="certificate-spot">駐車位置番号（入力必須・数字／英字）</label>
      <input id="certificate-spot" className="text-input spot-confirm-input" type="text" inputMode="numeric" value={spot} onChange={(event) => setSpot(event.target.value)} placeholder="例：17（直接入力する場合）" />
      <div className="spot-quick-layout" aria-label="駐車位置番号の候補">{quickColumns.map((column, columnIndex) => <div key={columnIndex} className="spot-quick-column"><span className="spot-quick-column-label">{parkingLayout === 'sugie' ? (columnIndex === 0 ? '左側・下側' : '中央・右側') : columnIndex === 0 ? '左側 1〜8' : '右側 21〜9'}</span><div className="spot-quick-column-buttons">{column.map((quickSpot) => <button key={quickSpot} type="button" className={spot === quickSpot ? 'selected' : ''} onClick={() => setSpot(quickSpot)}>{quickSpot}</button>)}</div></div>)}</div>
      <div className="spot-confirm-actions"><button type="button" className="primary-button" disabled={!normalizeSpot(spot)} onClick={() => onConfirm(record.id, spot)}>{spot ? `${formatSpotLabel(spot)}で発行確定` : '番号を入力してください'}</button><button type="button" className="exception-button" onClick={() => onConfirm(record.id, '')}>番号不明のまま発行（例外）</button></div>
    </section>
  </div>
}

function NoteSheet({ record, onSave, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  const [presets, setPresets] = useState(record?.notePresets || [])
  const [memo, setMemo] = useState(record?.memo || '')
  if (!record) return null
  const togglePreset = (note) => setPresets((current) => current.includes(note) ? current.filter((item) => item !== note) : [...current, note])
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="note-sheet-title" tabIndex="-1">
      <div className="sheet-handle" />
      <div className="sheet-heading"><div><span className="eyebrow">{getRecordSpotLabel(record)}の記録</span><h2 id="note-sheet-title">例外メモを選択</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <div className="note-options">{COMMON_NOTES.map((note) => <button key={note} type="button" className={`note-option ${presets.includes(note) ? 'selected' : ''}`} onClick={() => togglePreset(note)}>{presets.includes(note) && <Icon name="check" size={18} />}{note}</button>)}</div>
      <label className="field-label" htmlFor="free-memo">自由メモ（任意）</label>
      <textarea id="free-memo" className="text-input memo-input" value={memo} onChange={(event) => setMemo(event.target.value)} placeholder="メモを入力してください" rows="3" />
      <div className="sheet-footer"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="button" className="primary-button" onClick={() => onSave(record.id, { notePresets: presets, memo })}>メモを保存</button></div>
    </section>
  </div>
}

function ReportSheet({ record, onSave, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  const [reportType, setReportType] = useState(record?.reportType || 'normal')
  const [flags, setFlags] = useState(normalizeReportFlags(record?.reportFlags))
  const [reportMemo, setReportMemo] = useState(record?.reportMemo || '')
  if (!record) return null
  const toggleFlag = (flag) => setFlags((current) => ({ ...current, [flag]: !current[flag] }))
  const visibleFlags = reportType === 'issuanceDefect' ? REPORT_FLAGS.filter((flag) => flag.id === 'issuanceFailedOnce') : REPORT_FLAGS.filter((flag) => flag.id !== 'issuanceFailedOnce')
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="report-sheet-title" tabIndex="-1">
      <div className="sheet-handle" />
      <div className="sheet-heading"><div><span className="eyebrow">{getRecordSpotLabel(record)}の退店後報告</span><h2 id="report-sheet-title">LINE報告パターン</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">精算後、必要に応じて選択してください。選んだ形式と補足は、この記録のLINE報告に反映されます。</p>
      <div className="report-options" aria-label="LINE報告パターン">
        {REPORT_TYPES.map((type) => <button key={type.id} type="button" className={`report-type-option ${reportType === type.id ? 'selected' : ''}`} aria-pressed={reportType === type.id} onClick={() => setReportType(type.id)}><strong>{type.label}</strong><small>{type.description}</small></button>)}
      </div>
      {reportType !== 'normal' && reportType !== 'serviceTicket' && <>
        <div className="field-label">報告に含める内容</div>
        <div className="report-flag-options">{visibleFlags.map((flag) => <button key={flag.id} type="button" className={`report-flag-option ${flags[flag.id] ? 'selected' : ''}`} aria-pressed={Boolean(flags[flag.id])} onClick={() => toggleFlag(flag.id)}>{flags[flag.id] && <Icon name="check" size={16} />}{flag.label}</button>)}</div>
      </>}
      <label className="field-label" htmlFor="report-memo">報告に追加する補足（任意）</label>
      <textarea id="report-memo" className="text-input memo-input" value={reportMemo} onChange={(event) => setReportMemo(event.target.value)} rows="3" placeholder="例：店内でサービス券を受け取られていました" />
      <div className="sheet-footer"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="button" className="primary-button" onClick={() => onSave(record.id, { reportType, reportFlags: flags, reportMemo })}>報告設定を保存</button></div>
    </section>
  </div>
}

function EditModal({ record, initialField = 'spot', onSave, onDelete, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  const [error, setError] = useState('')
  const [form, setForm] = useState({
    spot: record.spot,
    startedAt: formatDateTimeInput(record.startedAt),
    issuedAt: formatDateTimeInput(record.issuedAt),
    settledAt: formatDateTimeInput(record.settledAt),
    notePresets: record.notePresets || [],
    memo: record.memo || '',
  })
  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    setError('')
  }
  const togglePreset = (note) => update('notePresets', form.notePresets.includes(note) ? form.notePresets.filter((item) => item !== note) : [...form.notePresets, note])
  const submit = (event) => {
    event.preventDefault()
    const spot = normalizeSpot(form.spot)
    const entryError = getEntryTimeError(form.startedAt)
    if (entryError) return setError(entryError)
    const startedAt = resolveEditedDateTimeInput(form.startedAt, record.startedAt) || record.startedAt
    const issuedAt = resolveEditedDateTimeInput(form.issuedAt, record.issuedAt)
    const settledAt = resolveEditedDateTimeInput(form.settledAt, record.settledAt)
    if ([issuedAt, settledAt].some((value) => value && new Date(value).getTime() < new Date(startedAt).getTime())) return setError('入庫時間は証明書発行・精算時刻以前にしてください。')
    onSave(record.id, { spot, startedSpot: record.startedSpot || spot, spotConfirmedAt: issuedAt ? (record.spotConfirmedAt || issuedAt) : null, spotSource: spot ? 'edit' : 'unknown', startedAt, issuedAt, settledAt, exitCompletedAt: settledAt ? record.exitCompletedAt : null, lineReportedAt: settledAt ? record.lineReportedAt : null, status: settledAt ? 'settled' : issuedAt ? 'issued' : 'parking', notePresets: form.notePresets, memo: form.memo })
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-modal-title" tabIndex="-1">
      <div className="modal-heading"><div><span className="eyebrow">記録を修正</span><h2 id="edit-modal-title">{getRecordSpotLabel(record)}の詳細</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <form onSubmit={submit}>
        <div className="form-grid"><label className="field-label">駐車位置番号<input data-dialog-initial-focus={initialField === 'spot' || undefined} className="text-input" type="text" inputMode="numeric" placeholder="未入力でも可" value={form.spot || ''} onChange={(event) => update('spot', event.target.value)} /></label><label className="field-label">入庫時間<input data-dialog-initial-focus={initialField === 'startedAt' || undefined} className="text-input" type="datetime-local" step="1" required value={form.startedAt} onChange={(event) => update('startedAt', event.target.value)} /></label><label className="field-label">証明書発行<input className="text-input" type="datetime-local" step="1" value={form.issuedAt} onChange={(event) => update('issuedAt', event.target.value)} /></label><label className="field-label">精算時刻<input className="text-input" type="datetime-local" step="1" value={form.settledAt} onChange={(event) => update('settledAt', event.target.value)} /></label></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="field-label">例外メモ</div><div className="note-options compact">{COMMON_NOTES.map((note) => <button key={note} type="button" className={`note-option ${form.notePresets.includes(note) ? 'selected' : ''}`} onClick={() => togglePreset(note)}>{form.notePresets.includes(note) && <Icon name="check" size={16} />}{note}</button>)}</div>
        <label className="field-label" htmlFor="edit-memo">自由メモ</label><textarea id="edit-memo" className="text-input memo-input" value={form.memo} onChange={(event) => update('memo', event.target.value)} rows="3" placeholder="メモを入力してください" />
        <div className="modal-footer"><button type="button" className="subtle-button danger delete-record" onClick={() => onDelete(record)}>この記録を削除</button><div className="footer-right"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="submit" className="primary-button">変更を保存</button></div></div>
      </form>
    </section>
  </div>
}

function DeleteAllDialog({ count, onConfirm, onClose }) {
  const dialogRef = useDialogFocus(onClose)
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section ref={dialogRef} className="edit-modal delete-all-modal" role="dialog" aria-modal="true" aria-labelledby="delete-all-title" tabIndex="-1">
      <div className="modal-heading"><div><span className="eyebrow">当日の履歴</span><h2 id="delete-all-title">履歴を全件削除しますか？</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close" /></button></div>
      <p className="spot-confirm-help">精算済みの履歴{count}件を削除します。駐車中・精算待ちの記録は残ります。</p>
      <div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>キャンセル</button><button type="button" className="delete-all-confirm-button" onClick={onConfirm}><Icon name="trash" size={17} />削除する</button></div>
    </section>
  </div>
}

function useWideWorkspace(nativeAndroid) {
  const enabled = nativeAndroid || IS_LIQUID_GLASS_DEMO
  const widthQuery = '(min-width: 680px)'
  const touchQuery = '(pointer: coarse)'
  const [wide, setWide] = useState(false)
  useEffect(() => {
    if (!enabled || !window.matchMedia) return undefined
    const width = window.matchMedia(widthQuery)
    const touch = window.matchMedia(touchQuery)
    const update = () => {
      // 横向きのカバー画面では短辺が足りないので1画面にする。
      const hasWideDisplay = Math.min(window.screen.width, window.screen.height) >= 680
      setWide(width.matches && (!(nativeAndroid || touch.matches) || hasWideDisplay))
    }
    update()
    width.addEventListener('change', update)
    touch.addEventListener('change', update)
    window.addEventListener('resize', update)
    return () => {
      width.removeEventListener('change', update)
      touch.removeEventListener('change', update)
      window.removeEventListener('resize', update)
    }
  }, [enabled, nativeAndroid])
  return enabled && wide
}

// 3画面は横向きなど幅に余裕がある時だけ使う
function useViewportMatch(query, enabled) {
  const [capable, setCapable] = useState(() => Boolean(window.matchMedia?.(query).matches))
  useEffect(() => {
    if (!enabled || !window.matchMedia) return undefined
    const media = window.matchMedia(query)
    const update = () => setCapable(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [enabled, query])
  return enabled && capable
}

function PaneCountToggle({ count, onChange, min = 2, max = 3 }) {
  return <span className="pane-count-toggle" role="group" aria-label="画面の数">
    {[1, 2, 3].filter((value) => value >= min && value <= max).map((value) => (
      <button key={value} type="button" aria-pressed={count === value} className={count === value ? 'active' : ''} onClick={() => onChange(value)}>{value}画面</button>
    ))}
  </span>
}

function WorkspacePane({ side, view, active, locked = false, onSelect, onActivate, children }) {
  const scrollRef = useRef(null)
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [view])
  const sideLabel = PANE_LABELS[side]
  return <section className={`workspace-pane${active ? ' is-active' : ''}`} aria-label={`${sideLabel}の画面`} onPointerDownCapture={onActivate} onFocusCapture={onActivate}>
    <header className="workspace-pane-header">{locked ? <div className="workspace-pane-title"><span>{sideLabel}</span><strong>{WORKSPACE_OPTIONS.find((option) => option.id === view)?.label}</strong></div> : <label><span>{sideLabel}</span><select aria-label={`${sideLabel}の表示`} value={view} onChange={(event) => onSelect(event.target.value)}>{WORKSPACE_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>}{active && <span className="workspace-pane-target">操作中</span>}</header>
    <div className="workspace-pane-content" ref={scrollRef}>{children}</div>
  </section>
}

function ParkingRecordView({ parkingRecords, now, openRecordEditor, issueCertificate, setNoteRecord, deleteRecord, activeStoreConfig, startUnknownRecord, records, startRecord, headingId = 'record-heading' }) {
  return <section className="view-section record-view" aria-labelledby={headingId}>
        <div className="section-heading"><div><h1 id={headingId}>駐車番号を選択</h1><p>番号が分かるときはタップ。分からないときは発行時に入力できます。</p></div><span className="section-count">対応中 {parkingRecords.length}件</span></div>
        {parkingRecords.length > 0 && <div className="active-panel"><div className="active-panel-heading"><span className="live-dot" />タイマー動作中（発行時に番号入力）</div>{parkingRecords.map((record) => { const elapsed = getElapsedSeconds(record, now); const overLimit = elapsed > 90; return <div className={`active-record${overLimit ? ' is-over-limit' : ''}`} key={record.id}><div className="active-summary"><strong className={!getRecordSpot(record) ? 'unknown' : ''}>{getRecordSpotLabel(record)}</strong><div><StatusBadge status="parking" /><div className="active-time">{elapsed}<small>秒</small><span>{formatDuration(elapsed)}</span></div><div className={`active-limit${overLimit ? ' over' : ''}`}>{overLimit ? `90秒を${elapsed - 90}秒超過` : `90秒まであと${90 - elapsed}秒`}</div><button type="button" className="entry-time-link active-entry-time" aria-label={`${getRecordSpotLabel(record)}の入庫時間を修正`} onClick={() => openRecordEditor(record, 'startedAt')}><span>入庫時間</span><time dateTime={record.startedAt}>{formatTime(record.startedAt)}</time><Icon name="edit" size={13} /></button></div></div><div className="active-actions"><ParkingAction type="button" className="primary-button issue-button" onClick={() => issueCertificate(record)}><Icon name="check" size={20} /><span>証明書発行＋番号入力</span></ParkingAction><div className="active-more-actions"><button type="button" className="secondary-button note-button" onClick={() => setNoteRecord(record)}><Icon name="note" size={16} />メモ</button><button type="button" className="secondary-button note-button" onClick={() => openRecordEditor(record)}><Icon name="edit" size={16} />編集</button><button type="button" className="secondary-button note-button danger" onClick={() => deleteRecord(record)}><Icon name="trash" size={16} />削除</button></div></div></div> })}</div>}
        <div className="parking-area"><div className="area-heading"><h2>駐車位置番号</h2><span>{PARKING_LAYOUTS[activeStoreConfig.parkingLayout]?.label}</span></div><ParkingAction type="button" className="unknown-start-button" onClick={startUnknownRecord}><Icon name="plus" size={20} /><span><strong>番号未入力でタイマー開始</strong><small>駐車証明発行時に番号を入力</small></span></ParkingAction><ParkingGrid records={records} layoutId={activeStoreConfig.parkingLayout} onStart={startRecord} onOpenRecord={openRecordEditor} /></div>
        {parkingRecords.length === 0 && <EmptyState title="タイマー動作中の車両はありません" detail="車が駐車したら、番号ボタンまたは番号未入力で開始を押してください。" />}
      </section>
}

function IssuedRecordsView({ issuedRecords, now, settleRecord, setNoteRecord, openRecordEditor, deleteRecord, headingId = 'issued-heading' }) {
  return <section className="view-section" aria-labelledby={headingId}><div className="section-heading"><div><h1 id={headingId}>発行済み・精算待ち</h1><p>証明書を発行した車両の精算を記録します。番号の編集・削除もここから行えます。</p></div><span className="section-count">{issuedRecords.length}件</span></div>{issuedRecords.length === 0 ? <EmptyState title="精算待ちの車両はありません" detail="証明書発行後の車両がここに表示されます。" /> : <div className="record-list">{issuedRecords.map((record) => <RecordRow key={record.id} record={record} now={now} action={settleRecord} actionLabel="精算" onNote={setNoteRecord} onEdit={openRecordEditor} onDelete={deleteRecord} />)}</div>}</section>
}

function HistoryView({ settledRecords, now, setDeleteAllOpen, generateLineText, lineText, copyLineText, setNoteRecord, setReportRecord, openRecordEditor, deleteRecord, headingId = 'history-heading' }) {
  return <section className="view-section" aria-labelledby={headingId}><div className="section-heading"><div><h1 id={headingId}>本日の履歴</h1><p>精算済みの記録を確認・修正できます。90秒以内の記録はまとめて報告できます。</p></div><div className="section-heading-actions"><span className="section-count">{settledRecords.length}件</span><button type="button" className="subtle-button danger history-clear-button" disabled={settledRecords.length === 0} onClick={() => setDeleteAllOpen(true)}><Icon name="trash" size={16} />履歴を全件削除</button></div></div><div className="line-tools"><div><strong>まとめ報告</strong><span>精算済み・90秒以内の記録をまとめます。コピー後もいつでも再生成できます。</span></div><button type="button" className="line-button" aria-label="LINE まとめて報告文を生成" onClick={generateLineText}><span className="line-mark">LINE</span>まとめて報告文を生成</button></div>{lineText && <div className="line-output"><div className="line-output-heading"><strong>生成されたテキスト</strong><button type="button" className="copy-button" onClick={copyLineText}><Icon name="copy" size={17} />コピー</button></div><textarea readOnly value={lineText} aria-label="LINE用テキスト" /></div>}{settledRecords.length === 0 ? <EmptyState title="完了した記録はありません" detail="精算ボタンを押した記録がここに表示されます。" /> : <div className="record-list history-list">{settledRecords.map((record) => <RecordRow key={record.id} record={record} now={now} onNote={setNoteRecord} onReport={setReportRecord} onEdit={openRecordEditor} onDelete={deleteRecord} />)}</div>}</section>
}

function App() {
  const nativeAndroid = isNativeAndroid()
  const wideWorkspace = useWideWorkspace(nativeAndroid)
  const threePaneCapable = useViewportMatch('(min-width: 900px)', wideWorkspace)
  const wideDesktop = useViewportMatch('(min-width: 1100px) and (pointer: fine)', IS_LIQUID_GLASS_DEMO)
  const saveLayout = nativeAndroid || IS_LIQUID_GLASS_DEMO
  const [workspaceViews, setWorkspaceViews] = useState(loadWorkspaceViews)
  const [activePane, setActivePane] = useState('left')
  const [paneCountSetting, setPaneCountSetting] = useState(() => loadPaneCount(IS_LIQUID_GLASS_DEMO))
  const [navigationSide, setNavigationSide] = useState(loadNavigationSide)
  const [todayKey, setTodayKey] = useState(() => getDateKey())
  const todayKeyRef = useRef(todayKey)
  const [now, setNow] = useState(Date.now())
  const restartRule = getRestartRule()
  const [settings, setSettings] = useState(() => loadSettings())
  const [theme, setTheme] = useState(() => {
    const initialTheme = loadTheme()
    applyTheme(initialTheme)
    return initialTheme
  })
  const [records, setRecords] = useState(() => loadRecords(todayKey))
  const [workReport, setWorkReport] = useState(() => loadWorkReport(todayKey))
  const [activeView, setActiveView] = useState('record')
  const [noteRecord, setNoteRecord] = useState(null)
  const [reportRecord, setReportRecord] = useState(null)
  const [editRecord, setEditRecord] = useState(null)
  const [editInitialField, setEditInitialField] = useState('spot')
  const [issueRecord, setIssueRecord] = useState(null)
  const [lineText, setLineText] = useState('')
  const [lineReportTargetIds, setLineReportTargetIds] = useState([])
  const [workLineText, setWorkLineText] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [storeSelectorOpen, setStoreSelectorOpen] = useState(false)
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [isScrolling, setIsScrolling] = useState(false)
  const [tutorialState, setTutorialState] = useState(() => IS_LIQUID_GLASS_DEMO || hasSeenTutorial() ? 'closed' : 'welcome')
  const reportInputSignatureRef = useRef(null)
  const notificationPermissionRequestedRef = useRef(false)

  useEffect(() => {
    if (IS_LIQUID_GLASS_DEMO) document.title = '精算機補助｜Liquid Glass デモ'
    else if (IS_PREVIEW) document.title = '精算機補助｜テスト版'
  }, [])

  useEffect(() => {
    if (saveLayout) saveWorkspaceViews(workspaceViews)
  }, [saveLayout, workspaceViews])

  useEffect(() => {
    if (saveLayout && paneCountSetting !== null) savePaneCount(paneCountSetting)
  }, [saveLayout, paneCountSetting])

  useEffect(() => {
    if (saveLayout) saveNavigationSide(navigationSide)
  }, [saveLayout, navigationSide])

  const storeConfigs = useMemo(() => WORK_STORES.map((config) => {
    const label = settings.storeLabels[config.id] || config.defaultLabel
    return { ...config, label, arrivalText: config.id === 'storeB' ? `ただいま、${label}に到着しました。` : config.arrivalText }
  }), [settings])
  const operationStoreOptions = useMemo(() => OPERATION_STORES.map((option) => ({ ...option, label: settings.storeLabels[option.id] || option.defaultLabel })), [settings])
  const activeStoreConfig = useMemo(() => operationStoreOptions.find((option) => option.id === workReport.activeStoreId) || null, [operationStoreOptions, workReport.activeStoreId])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextNow = Date.now()
      const nextDateKey = getDateKey(new Date(nextNow))
      setNow(nextNow)
      if (nextDateKey === todayKeyRef.current) return

      todayKeyRef.current = nextDateKey
      setTodayKey(nextDateKey)
      setRecords(loadRecords(nextDateKey))
      setWorkReport(loadWorkReport(nextDateKey))
      setToast('日付が変わったため、新しい日の記録へ切り替えました')
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    localStorage.setItem(`${STORAGE_PREFIX}${todayKey}`, JSON.stringify(records))
  }, [records, todayKey])

  useEffect(() => {
    syncParkingLiveActivities(records)
  }, [records])

  useEffect(() => {
    if (!isNativeAndroid()) return undefined
    let cancelled = false
    const activeRecords = nativeActivityRecords(records)
    const sync = async () => {
      if (activeRecords.length > 0 && !notificationPermissionRequestedRef.current) {
        notificationPermissionRequestedRef.current = true
        try {
          await ParkingNotification.requestPermission()
        } catch {
          // The notification can still be enabled manually from Android settings.
        }
      }
      if (!cancelled) await syncParkingNotifications(records)
    }
    void sync()
    return () => {
      cancelled = true
    }
  }, [records])

  useEffect(() => {
    localStorage.setItem(`${WORK_STORAGE_PREFIX}${todayKey}`, JSON.stringify(workReport))
  }, [todayKey, workReport])

  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  }, [settings])

  useEffect(() => {
    applyTheme(theme)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // The app remains usable when storage is unavailable.
    }
  }, [theme])

  useEffect(() => {
    const nextSignature = `${todayKey}:${getReportInputSignature(records)}`
    if (reportInputSignatureRef.current === null) {
      reportInputSignatureRef.current = nextSignature
      return
    }
    if (reportInputSignatureRef.current === nextSignature) return
    reportInputSignatureRef.current = nextSignature
    setLineText('')
    setLineReportTargetIds([])
  }, [records, todayKey])

  useEffect(() => {
    let hideTimer
    const handleScroll = () => {
      setIsScrolling(true)
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setIsScrolling(false), 180)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      window.clearTimeout(hideTimer)
    }
  }, [])

  useEffect(() => {
    setWorkLineText('')
  }, [workReport])

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    // Native Android builds use the bundled files directly. Keeping a Service
    // Worker there can make an app update continue serving the previous bundle.
    if (!import.meta.env.PROD || IS_PREVIEW) return
    if (Capacitor.isNativePlatform()) return
    if ('serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  }, [])

  const parkingRecords = useMemo(() => records.filter((record) => record.status === 'parking').sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt)), [records])
  const issuedRecords = useMemo(() => records.filter((record) => record.status === 'issued').sort((a, b) => new Date(a.issuedAt) - new Date(b.issuedAt)), [records])
  const settledRecords = useMemo(() => records.filter((record) => record.status === 'settled').sort((a, b) => new Date(b.settledAt || b.startedAt) - new Date(a.settledAt || a.startedAt)), [records])

  const notify = (message) => setToast(message)
  const closeTutorial = (result = 'skipped') => {
    rememberTutorial(result === 'completed' ? 'completed' : 'skipped')
    setTutorialState('closed')
  }
  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark')
  const selectView = (view) => {
    // 3画面は表示が固定なので、押したタブの画面を操作中にする
    if (paneCount === 3 && view !== 'work') setActivePane(Object.keys(THREE_PANE_VIEWS).find((side) => THREE_PANE_VIEWS[side] === view) || activePane)
    else if (paneCount === 2 && view !== 'work') setWorkspaceViews((current) => ({ ...current, [layoutActivePane]: view }))
    setActiveView(view)
    setIsScrolling(false)
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }
  const updateRecord = (id, patch) => setRecords((current) => current.map((record) => record.id === id ? { ...record, ...patch } : record))
  const updateWorkStore = (storeId, patch) => setWorkReport((current) => ({ ...current, stores: { ...current.stores, [storeId]: { ...current.stores[storeId], ...patch } } }))
  const updateWorkSchedule = (patch) => setWorkReport((current) => {
    const storeId = current.activeStoreId
    if (!storeId) return current
    const store = current.stores[storeId]
    return { ...current, stores: { ...current.stores, [storeId]: { ...store, schedule: { ...store.schedule, ...patch } } } }
  })
  const selectOperationStore = (storeId) => {
    const selected = operationStoreOptions.find((option) => option.id === storeId)
    if (!selected) return
    setWorkReport((current) => ({ ...current, activeStoreId: selected.id }))
    setStoreSelectorOpen(false)
    setActiveView('record')
    setLineText('')
    setLineReportTargetIds([])
    notify(`${selected.label}で本日の稼働を開始しました`)
  }

  const startRecord = (spot) => {
    const normalizedSpot = normalizeSpot(spot)
    const occupied = records.some((record) => getRecordSpot(record) === normalizedSpot && record.status !== 'settled')
    if (occupied) return notify(`${formatSpotLabel(normalizedSpot)}は現在対応中です`)
    const record = { id: makeId(), spot: normalizedSpot, startedSpot: normalizedSpot, unknownLabel: null, spotConfirmedAt: null, spotSource: normalizedSpot ? 'start' : 'unknown', startedAt: new Date().toISOString(), issuedAt: null, settledAt: null, exitCompletedAt: null, lineReportedAt: null, reportType: 'normal', reportFlags: normalizeReportFlags(), reportMemo: '', status: 'parking', notePresets: [], memo: '' }
    setRecords((current) => [...current, record])
    notify(`${formatSpotLabel(normalizedSpot, '番号未入力')}のタイマーを開始しました`)
  }

  const startUnknownRecord = () => {
    const unknownLabel = String(records.filter((record) => !getRecordSpot(record) && record.status !== 'settled').length + 1)
    const record = { id: makeId(), spot: null, startedSpot: null, unknownLabel, spotConfirmedAt: null, spotSource: 'unknown', startedAt: new Date().toISOString(), issuedAt: null, settledAt: null, exitCompletedAt: null, lineReportedAt: null, reportType: 'normal', reportFlags: normalizeReportFlags(), reportMemo: '', status: 'parking', notePresets: [], memo: '' }
    setRecords((current) => [...current, record])
    notify(`番号未入力 #${unknownLabel}のタイマーを開始しました`)
  }

  const issueCertificate = (record) => {
    setIssueRecord(record)
  }

  const confirmCertificateIssue = (id, rawSpot) => {
    const current = records.find((record) => record.id === id)
    if (!current) return
    const inputSpot = normalizeSpot(rawSpot)
    const nextSpot = inputSpot || getRecordSpot(current)
    const duplicated = nextSpot && records.some((record) => record.id !== id && record.status !== 'settled' && getRecordSpot(record) === nextSpot)
    if (duplicated) {
      notify(`${formatSpotLabel(nextSpot)}は現在対応中です。番号を確認してください`)
      return
    }
    const issuedAt = new Date().toISOString()
    updateRecord(id, { spot: nextSpot, spotConfirmedAt: nextSpot ? issuedAt : null, spotSource: nextSpot ? 'issue' : 'unknown', issuedAt, status: 'issued' })
    setIssueRecord(null)
    notify(`${formatSpotLabel(nextSpot)}・${getElapsedSeconds({ ...current, issuedAt }, Date.now())}秒で発行を記録しました`)
  }

  const settleRecord = (record) => {
    const settledAt = new Date().toISOString()
    updateRecord(record.id, { settledAt, exitCompletedAt: settledAt, lineReportedAt: null, status: 'settled' })
    notify(`${getRecordSpotLabel(record)}の精算を記録しました`)
  }

  const saveNotes = (id, patch) => {
    const current = records.find((record) => record.id === id)
    if (!current) return
    updateRecord(id, { ...patch, exitCompletedAt: current.exitCompletedAt, lineReportedAt: null })
    setNoteRecord(null)
    notify('メモを保存しました')
  }

  const saveReportSettings = (id, patch) => {
    updateRecord(id, { reportType: patch.reportType || 'normal', reportFlags: normalizeReportFlags(patch.reportFlags), reportMemo: patch.reportMemo || '', lineReportedAt: null })
    setReportRecord(null)
    notify('LINE報告の形式を保存しました')
  }

  const openRecordEditor = (record, initialField = 'spot') => {
    setEditRecord(record)
    setEditInitialField(initialField)
  }

  const saveEdit = (id, patch) => {
    const current = records.find((record) => record.id === id)
    const nextSpot = normalizeSpot(patch.spot)
    const duplicated = current && patch.status !== 'settled' && nextSpot && records.some((record) => record.id !== id && record.status !== 'settled' && getRecordSpot(record) === nextSpot)
    if (duplicated) {
      notify(`${formatSpotLabel(nextSpot)}は現在対応中です。番号を確認してください`)
      return
    }
    updateRecord(id, { ...patch, lineReportedAt: null })
    setEditRecord(null)
    notify(`${formatSpotLabel(nextSpot, '番号未入力')}の記録を更新しました`)
  }

  const deleteRecord = (record) => {
    if (!window.confirm(`${getRecordSpotLabel(record)}の記録を削除しますか？\nこの操作は元に戻せません。`)) return
    setRecords((current) => current.filter((item) => item.id !== record.id))
    setEditRecord(null)
    setNoteRecord(null)
    setReportRecord(null)
    setIssueRecord(null)
    setLineText('')
    setLineReportTargetIds([])
    notify('記録を削除しました。LINE報告を再生成してください')
  }

  const deleteAllSettledRecords = () => {
    if (settledRecords.length === 0) {
      setDeleteAllOpen(false)
      return
    }
    const count = settledRecords.length
    const settledIds = new Set(settledRecords.map((record) => record.id))
    setRecords((current) => current.filter((record) => !settledIds.has(record.id)))
    setDeleteAllOpen(false)
    setEditRecord(null)
    setNoteRecord(null)
    setReportRecord(null)
    setIssueRecord(null)
    setLineText('')
    setLineReportTargetIds([])
    notify(`${count}件の履歴を削除しました`)
  }

  const generateLineText = () => {
    // シフト終了時刻やコピー済みかどうかに関係なく、90秒以内の履歴を再生成できるようにする。
    // コピー済みの記録は対象から消さず、報告済み状態だけを維持する。
    const reportRecords = settledRecords.filter((record) => getElapsedSeconds(record, now) <= 90)
    const pendingReportRecords = reportRecords.filter((record) => !record.lineReportedAt)
    const storeLabel = activeStoreConfig?.label || storeConfigs.find((config) => config.id === 'storeB').label
    const sortedRecords = [...reportRecords].sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt))
    const normalRecords = sortedRecords.filter((record) => !record.reportType || record.reportType === 'normal')
    const detailedRecords = sortedRecords.filter((record) => record.reportType && record.reportType !== 'normal')
    const recordsText = normalRecords.map((record) => {
      const elapsedText = record.issuedAt ? `駐車→証明書発行${getElapsedSeconds(record, now)}秒` : '駐車→証明書発行できず'
      const issuedText = record.issuedAt ? `${formatTime(record.issuedAt).replace(':', '：')}…証明書発行` : `${formatTime(record.startedAt).replace(':', '：')}…証明書発行できず`
      const settledText = record.settledAt ? `${formatTime(record.settledAt).replace(':', '：')}…精算` : '精算時間不明'
      return [`・駐車位置番号:${formatSpotLabel(getRecordSpot(record), '番号未入力')}`, elapsedText, issuedText, settledText, ...getReportNoteLines(record)].join('\n')
    }).join('\n\n')
    const sections = []
    if (normalRecords.length > 0) {
      const hasException = normalRecords.some((record) => Boolean(getNotes(record)))
      const reportHeader = [`【${storeLabel}】`, 'お疲れ様です。', hasException ? '1分30秒以内の記録ですが、一部メモあり。' : '1分30秒以内の件ですが問題なく発行されております。'].join('\n')
      sections.push(`${reportHeader}${recordsText ? `\n\n${recordsText}` : ''}`)
    }
    detailedRecords.forEach((record) => sections.push(buildDetailedReportText(record, storeLabel)))
    if (sections.length === 0) {
      sections.push([`【${storeLabel}】`, 'お疲れ様です。', '報告待ちの1分30秒以内の記録はありません。'].join('\n'))
    }
    setLineReportTargetIds(pendingReportRecords.map((record) => record.id))
    setLineText(sections.join('\n\n\n'))
    if (reportRecords.length > 0) {
      notify(pendingReportRecords.length > 0 ? `${pendingReportRecords.length}件の90秒以内のまとめ報告を生成しました` : '報告済みの記録を再生成しました')
    } else {
      notify('報告待ちの1分30秒以内の記録はありません')
    }
  }

  const copyLineText = async () => {
    await copyToClipboard(lineText)
    if (lineReportTargetIds.length > 0) {
      const reportedAt = new Date().toISOString()
      setRecords((current) => current.map((record) => lineReportTargetIds.includes(record.id) ? { ...record, lineReportedAt: reportedAt } : record))
      setLineReportTargetIds([])
      notify('コピーしました。報告済みにしました')
      return
    }
    notify('クリップボードにコピーしました')
  }

  const generateWorkLineText = () => {
    setWorkLineText(buildWorkLineText(workReport, storeConfigs))
    notify('勤務報告を生成しました')
  }

  const saveSettings = (nextSettings) => {
    setSettings(normalizeSettings(nextSettings))
    setSettingsOpen(false)
    setLineText('')
    setLineReportTargetIds([])
    setWorkLineText('')
    notify('店舗名を端末内に保存しました')
  }

  const copyWorkLineText = async () => {
    await copyToClipboard(workLineText)
    notify('クリップボードにコピーしました')
  }

  const tabItems = [
    { id: 'record', label: '記録' },
    { id: 'work', label: '勤務報告' },
    { id: 'issued', label: '発行済み・精算待ち', mobileLabel: '精算待ち', count: issuedRecords.length },
    { id: 'history', label: '履歴', count: settledRecords.length },
  ]
  const primaryTabItems = tabItems.filter((tab) => tab.id !== 'work')
  const tutorialVisible = tutorialState === 'tour' || (tutorialState === 'welcome' && activeStoreConfig && records.length === 0 && !settingsOpen && !storeSelectorOpen)

  const maxPaneCount = threePaneCapable ? 3 : wideWorkspace ? 2 : 1
  const requestedPanes = paneCountSetting ?? (wideDesktop ? 1 : 2)
  const paneCount = Math.min(requestedPanes, maxPaneCount)
  const handedNavigation = paneCount > 1 && Boolean(activeStoreConfig)
  const splitWorkspace = handedNavigation && activeView !== 'work'
  const visibleSides = paneSides(paneCount)
  const layoutActivePane = paneCount === 2 && activePane === 'center' ? 'left' : activePane
  useEffect(() => {
    // 縦向きなどで3画面から2画面に戻った時、見えない中央を操作中のままにしない
    if (splitWorkspace && layoutActivePane !== activePane) {
      setActivePane(layoutActivePane)
      setActiveView(workspaceViews[layoutActivePane])
    }
  }, [splitWorkspace, layoutActivePane, activePane, workspaceViews])
  const changePaneCount = (count) => {
    setPaneCountSetting(count)
    if (count === 3) {
      const view = splitWorkspace ? paneViews[layoutActivePane] : activeView
      const side = Object.keys(THREE_PANE_VIEWS).find((key) => THREE_PANE_VIEWS[key] === view) || 'left'
      setActivePane(side)
      setActiveView(THREE_PANE_VIEWS[side])
    }
  }
  const paneViews = paneCount === 3 ? THREE_PANE_VIEWS : workspaceViews
  const navigationView = splitWorkspace ? paneViews[layoutActivePane] : activeView
  const renderOperationView = (view, side) => {
    const headingId = side ? `${view}-${side}-heading` : `${view}-heading`
    if (view === 'record') return <ParkingRecordView headingId={headingId} parkingRecords={parkingRecords} now={now} openRecordEditor={openRecordEditor} issueCertificate={issueCertificate} setNoteRecord={setNoteRecord} deleteRecord={deleteRecord} activeStoreConfig={activeStoreConfig} startUnknownRecord={startUnknownRecord} records={records} startRecord={startRecord} />
    if (view === 'issued') return <IssuedRecordsView headingId={headingId} issuedRecords={issuedRecords} now={now} settleRecord={settleRecord} setNoteRecord={setNoteRecord} openRecordEditor={openRecordEditor} deleteRecord={deleteRecord} />
    if (view === 'history') return <HistoryView headingId={headingId} settledRecords={settledRecords} now={now} setDeleteAllOpen={setDeleteAllOpen} generateLineText={generateLineText} lineText={lineText} copyLineText={copyLineText} setNoteRecord={setNoteRecord} setReportRecord={setReportRecord} openRecordEditor={openRecordEditor} deleteRecord={deleteRecord} />
    return null
  }

  const environmentClass = IS_LIQUID_GLASS_DEMO ? ' liquid-glass-demo' : IS_PREVIEW ? ' is-preview' : ''

  return <div className={`app-shell${nativeAndroid ? ' native-bottom-tabs' : ''}${splitWorkspace ? ' fold-workspace' : ''}${handedNavigation ? ' handed-navigation' : ''}${splitWorkspace && paneCount === 3 ? ' three-panes' : ''}${environmentClass}`}>
    {IS_PREVIEW && !IS_LIQUID_GLASS_DEMO && <aside className="preview-banner"><strong>テスト版</strong><span>本番の記録とは分かれています</span></aside>}
    <header className="app-header">
      <div className="brand-block">
        <div className="brand-mark">
          <span className="brand-dot" aria-hidden="true">{IS_LIQUID_GLASS_DEMO && 'P'}</span>
          <span>精算機補助</span>
        </div>
        {activeStoreConfig && !IS_LIQUID_GLASS_DEMO && <button type="button" className="header-store-button" onClick={() => setStoreSelectorOpen(true)} aria-label={`${activeStoreConfig.label}・店舗を変更`}>{activeStoreConfig.label}<Icon name="arrow" size={14} /></button>}
      </div>
      {!IS_LIQUID_GLASS_DEMO && <div className="header-date">{formatDateLabel()}</div>}
      <div className="header-actions">
        <button type="button" className="theme-toggle" aria-pressed={theme === 'dark'} aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'} onClick={toggleTheme}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} /><span>{theme === 'dark' ? 'ライト' : 'ダーク'}</span>
        </button>
        <button type="button" className="help-button tutorial-help-button" aria-label="使い方ガイドを開く" onClick={() => setTutorialState('tour')}>?</button>
        <button type="button" className="icon-button settings-button" aria-label="店舗名設定を開く" onClick={() => setSettingsOpen(true)}>
          {IS_LIQUID_GLASS_DEMO ? <Icon name="settings" size={24} /> : '⚙'}
        </button>
      </div>
    </header>
    {IS_LIQUID_GLASS_DEMO && <aside className="demo-notice"><strong>Liquid Glass デモ</strong><span>このブラウザにデモの記録を保存</span></aside>}
    {activeStoreConfig && (IS_LIQUID_GLASS_DEMO
      ? !handedNavigation && <GlassNavigation tabs={tabItems} value={navigationView} onSelect={selectView} />
      : <nav className="tab-nav" aria-label="メインメニュー">{tabItems.map((tab) => <NavigationTab key={tab.id} tab={tab} activeView={navigationView} onSelect={selectView} />)}</nav>)}
    <main className={`main-content ${activeStoreConfig ? '' : 'start-main-content'}`}>
      {!activeStoreConfig ? <StoreStartView dateLabel={formatDateLabel()} options={operationStoreOptions} onSelect={selectOperationStore} /> : <>
      <div className="day-banner">
        {IS_LIQUID_GLASS_DEMO
          ? <button type="button" className="demo-store-select" onClick={() => setStoreSelectorOpen(true)} aria-label={`${activeStoreConfig.label}・店舗を変更`}>{activeStoreConfig.label}<Icon name="arrow" size={18} /></button>
          : <span><Icon name="clock" size={18} />本日 {formatDateLabel()}{splitWorkspace && (threePaneCapable ? <PaneCountToggle count={paneCount} onChange={changePaneCount} /> : <span className="workspace-badge">2画面</span>)}</span>}
        <div className="day-banner-actions">
          {IS_LIQUID_GLASS_DEMO && maxPaneCount > 1 && activeView !== 'work' && <PaneCountToggle min={1} max={maxPaneCount} count={paneCount} onChange={changePaneCount} />}
          {splitWorkspace && paneCount === 2 && <button type="button" className="workspace-swap" onClick={() => setWorkspaceViews((current) => ({ left: current.right, right: current.left }))}>左右を入れ替え</button>}
          <button type="button" onClick={() => { setRecords(loadRecords(todayKey)); setWorkReport(loadWorkReport(todayKey)); notify('保存データを読み込みました') }}><Icon name="refresh" size={17} />更新</button>
          <button type="button" className={`secondary-nav-button ${activeView === 'work' ? 'active' : ''}`} onClick={() => selectView('work')}><Icon name="note" size={15} />勤務報告</button>
        </div>
      </div>

      {splitWorkspace ? <div className="workspace-grid" data-pane-count={paneCount} style={paneCount === 3 ? { gridTemplateColumns: visibleSides.map((side) => paneViews[side] === 'record' ? 'minmax(0, 1.6fr)' : 'minmax(0, 1fr)').join(' ') } : undefined} data-dock-side={navigationSide}>
        {visibleSides.map((side) => <WorkspacePane key={side} side={side} view={paneViews[side]} locked={paneCount === 3} active={layoutActivePane === side} onActivate={() => { setActivePane(side); setActiveView(paneViews[side]) }} onSelect={(view) => { setActivePane(side); setWorkspaceViews((current) => ({ ...current, [side]: view })); setActiveView(view) }}>{renderOperationView(paneViews[side], side)}</WorkspacePane>)}
      </div> : activeView === 'work' ? <WorkReportView report={workReport} storeConfigs={storeConfigs} restartRule={restartRule} lineText={workLineText} onStorePatch={updateWorkStore} onSchedulePatch={updateWorkSchedule} onNotify={notify} onGenerate={generateWorkLineText} onCopy={copyWorkLineText} /> : renderOperationView(activeView)}
      </>}
    </main>
    {activeStoreConfig && <>
      <footer className="app-footer">端末内に自動保存中 · {todayKey}</footer>
      {handedNavigation
        ? <HandedNavigation side={navigationSide} targetSide={splitWorkspace && paneCount === 2 ? layoutActivePane : null} targetText={splitWorkspace && paneCount === 3 ? '操作する画面を選択' : null} tabs={primaryTabItems} activeView={navigationView} onSelect={selectView} onMove={() => setNavigationSide((current) => current === 'right' ? 'left' : 'right')} />
        : IS_LIQUID_GLASS_DEMO
          ? <GlassNavigation mobile tabs={primaryTabItems} value={navigationView} onSelect={selectView} />
          : <nav className={`mobile-bottom-nav ${isScrolling ? 'is-scrolling' : ''}`} aria-label="主要メニュー" style={{ '--selected-index': Math.max(0, primaryTabItems.findIndex((tab) => tab.id === navigationView)) }}><span className={`mobile-tab-indicator${primaryTabItems.some((tab) => tab.id === navigationView) ? '' : ' is-hidden'}`} aria-hidden="true"><span /></span>{primaryTabItems.map((tab) => <NavigationTab key={tab.id} tab={tab} activeView={navigationView} onSelect={selectView} mobile />)}</nav>}
    </>}
    {noteRecord && <NoteSheet record={records.find((record) => record.id === noteRecord.id) || noteRecord} onSave={saveNotes} onClose={() => setNoteRecord(null)} />}
    {reportRecord && <ReportSheet record={records.find((record) => record.id === reportRecord.id) || reportRecord} onSave={saveReportSettings} onClose={() => setReportRecord(null)} />}
    {issueRecord && <SpotConfirmSheet record={records.find((record) => record.id === issueRecord.id) || issueRecord} parkingLayout={activeStoreConfig?.parkingLayout} onConfirm={confirmCertificateIssue} onClose={() => setIssueRecord(null)} />}
    {editRecord && <EditModal record={records.find((record) => record.id === editRecord.id) || editRecord} initialField={editInitialField} onSave={saveEdit} onDelete={deleteRecord} onClose={() => setEditRecord(null)} />}
    {deleteAllOpen && <DeleteAllDialog count={settledRecords.length} onConfirm={deleteAllSettledRecords} onClose={() => setDeleteAllOpen(false)} />}
    {storeSelectorOpen && activeStoreConfig && <StoreSwitchSheet options={operationStoreOptions} currentStoreId={activeStoreConfig.id} onSelect={selectOperationStore} onClose={() => setStoreSelectorOpen(false)} />}
    {settingsOpen && <SettingsSheet settings={settings} onSave={saveSettings} onClose={() => setSettingsOpen(false)} />}
    {tutorialVisible && <TutorialModal key={tutorialState} welcome={tutorialState === 'welcome'} onStart={() => setTutorialState('tour')} onClose={closeTutorial} parkingLayout={activeStoreConfig?.parkingLayout || 'meito'} storeLabel={activeStoreConfig?.label || '名東本通店'} />}
    {toast && !tutorialVisible && <div className="toast" role="status">{toast}</div>}
  </div>
}

export {
  App,
  buildDetailedReportText,
  buildWorkLineText,
  createDefaultWorkReport,
  formatDateTimeInput,
  getDateKey,
  getElapsedSeconds,
  getRestartRule,
  loadWorkReport,
  normalizeRecord,
  parseDateTimeInput,
  resolveEditedDateTimeInput,
  shouldRestartForStore,
}

if (typeof document !== 'undefined' && import.meta.env.MODE !== 'test') {
  const rootElement = document.getElementById('root')
  if (rootElement) createRoot(rootElement).render(<React.StrictMode><App /></React.StrictMode>)
}
