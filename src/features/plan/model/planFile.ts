import type { PlanDraft } from './draft'
import { isPlanFileDraft } from './planFileSchema'

export const planFileFormat = 'investment-calculators-life-phase-plan'
export const planFileVersion = 1
export const maximumPlanFileBytes = 2 * 1024 * 1024
export const planFileName = 'life-phase-plan.private.json'
const sizeError =
  'This plan file exceeds the 2 MiB limit. Choose a smaller plan file.'
const shapeError =
  'This file has unsupported or malformed plan fields, duplicate IDs, or unsafe references. No plans were changed.'
type FileResult<T> = { ok: true; value: T } | { ok: false; error: string }

export function serializePlanFile(plan: PlanDraft): FileResult<string> {
  if (!isPlanFileDraft(plan)) return { ok: false, error: shapeError }
  const text =
    JSON.stringify(
      {
        format: planFileFormat,
        version: planFileVersion,
        plan,
      },
      null,
      2,
    ) + '\n'
  return new TextEncoder().encode(text).byteLength > maximumPlanFileBytes
    ? { ok: false, error: sizeError }
    : { ok: true, value: text }
}

export function parsePlanFile(text: string): FileResult<PlanDraft> {
  if (
    text.length > maximumPlanFileBytes ||
    new TextEncoder().encode(text).byteLength > maximumPlanFileBytes
  )
    return { ok: false, error: sizeError }
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return {
      ok: false,
      error:
        'This file is not valid JSON. Choose a plan saved by this app. No plans were changed.',
    }
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('format' in value) ||
    value.format !== planFileFormat
  )
    return {
      ok: false,
      error:
        'This is not a life-phase plan file. Choose a plan saved by this app. No plans were changed.',
    }
  if (!('version' in value) || value.version !== planFileVersion)
    return {
      ok: false,
      error:
        'This plan file version is not supported. Use a compatible app version; keep the original file unchanged.',
    }
  if (
    Object.keys(value).some(
      (key) => !['format', 'version', 'plan'].includes(key),
    ) ||
    !('plan' in value) ||
    !isPlanFileDraft(value.plan)
  )
    return { ok: false, error: shapeError }
  return { ok: true, value: value.plan }
}

export async function readPlanFile(
  file: Pick<File, 'size' | 'text'>,
): Promise<FileResult<PlanDraft>> {
  if (file.size > maximumPlanFileBytes) return { ok: false, error: sizeError }
  let text: string
  try {
    text = await file.text()
  } catch {
    // File system failures must not expose paths or file contents in diagnostics.
    return {
      ok: false,
      error:
        'The selected file could not be read. Try selecting it again. No plans were changed.',
    }
  }
  return parsePlanFile(text)
}

export function requestPlanDownload(text: string): FileResult<null> {
  let url: string | undefined
  const link = document.createElement('a')
  try {
    url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    link.href = url
    link.download = planFileName
    document.body.append(link)
    link.click()
  } catch {
    return {
      ok: false,
      error:
        'The browser could not start the download. Your plan is still open; try saving again.',
    }
  } finally {
    link.remove()
    if (url) {
      const objectUrl = url
      // Allow the browser to start consuming the URL before releasing it.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    }
  }
  return { ok: true, value: null }
}
