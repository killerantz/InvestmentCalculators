import { useResearch } from './model/useResearch'
import { ResearchPage } from './ui/ResearchPage'

export function ResearchWorkspace() {
  return <ResearchPage model={useResearch()} />
}
