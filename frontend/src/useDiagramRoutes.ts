import { useEffect, useMemo, useState } from 'react'
import { applyManualRoutes, automaticRoutingInput, previewDiagramRoutes, routeDiagramEdges, type RoutingInput, type RoutingReference } from './edgeRouting'
import type { RoutePoint } from './notation'

interface RoutingResult {
  scope: string
  input: RoutingInput
  routes: Map<string, RoutePoint[]>
}

export function useDiagramRoutes(scope: string, input: RoutingInput): RoutingReference {
  // Project patches can replace arrays even when only a manual path changed. Keep the worker input
  // stable for equal geometry and topology so a saved edit does not start another full calculation.
  const nextAutomatic = useMemo(() => automaticRoutingInput(input), [input])
  const automaticKey = useMemo(() => JSON.stringify(nextAutomatic), [nextAutomatic])
  const automatic = useMemo(() => nextAutomatic, [automaticKey])
  const dense = automatic.edges.length >= 36 || automatic.nodes.length * automatic.edges.length >= 1200
  const [settled, setSettled] = useState<RoutingResult | null>(null)

  useEffect(() => {
    if (!dense || typeof Worker === 'undefined') return
    let worker: Worker
    try {
      worker = new Worker(new URL('./diagramRouting.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return
    }
    worker.onmessage = (event: MessageEvent<Map<string, RoutePoint[]>>) => {
      setSettled({ scope, input: automatic, routes: event.data })
    }
    worker.postMessage(automatic)
    return () => {
      worker.onmessage = null
      worker.terminate()
    }
  }, [scope, automatic, dense])

  const automaticRoutes = useMemo(() => {
    if (!dense) return routeDiagramEdges(automatic.nodes, automatic.edges)
    const reference = settled?.scope === scope ? { ...settled.input, routes: settled.routes } : undefined
    return reference && settled?.input === automatic ? reference.routes : previewDiagramRoutes(automatic, reference)
  }, [scope, automatic, dense, settled])
  return useMemo(() => ({ ...input, routes: applyManualRoutes(input, automaticRoutes) }), [input, automaticRoutes])
}
