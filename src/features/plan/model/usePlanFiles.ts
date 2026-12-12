import { useRef, useState } from 'react'
import type { PlanDraft } from './draft'
import {
  readPlanFile,
  requestPlanDownload,
  serializePlanFile,
} from './planFile'

export function usePlanFiles(
  plan: PlanDraft | undefined,
  addLoadedPlan: (draft: PlanDraft) => void,
) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    error: boolean
    message: string
    request: number
  } | null>(null)
  const sequence = useRef(0)
  const loading = useRef(false)
  const notify = (message: string, error = false) =>
    setNotice({ error, message, request: ++sequence.current })

  return {
    busy,
    notice,
    save: () => {
      if (!plan) throw new Error('Select a plan before saving.')
      const file = serializePlanFile(plan)
      if (!file.ok) {
        notify(file.error, true)
        return
      }
      const download = requestPlanDownload(file.value)
      notify(
        download.ok
          ? 'Download requested for the active plan, including its strategies and tax rules. Check your browser downloads; keep the file in a private location. Later edits require another save.'
          : download.error,
        !download.ok,
      )
    },
    load: async (file: File) => {
      if (loading.current) return
      loading.current = true
      setBusy(true)
      setNotice(null)
      try {
        const result = await readPlanFile(file)
        if (!result.ok) {
          notify(result.error, true)
          return
        }
        addLoadedPlan(result.value)
        notify(
          'Loaded as a new active plan. Existing plans and the original file are unchanged. Incomplete drafts are preserved; calculate to validate inputs and refresh results.',
        )
      } finally {
        loading.current = false
        setBusy(false)
      }
    },
  }
}
