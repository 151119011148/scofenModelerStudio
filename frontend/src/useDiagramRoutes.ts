import { useEffect, useMemo, useState } from 'react'
import { previewDiagramRoutes, routeDiagramEdges, type RoutingInput, type RoutingReference } from './edgeRouting'
import type { RoutePoint } from './notation'

interface RoutingResult {
  scope: string
  input: RoutingInput
  routes: Map<string, RoutePoint[]>
}

export function useDiagramRoutes(scope: string, input: RoutingInput): RoutingReference {
  const dense = input.edges.length >= 36 || input.nodes.length * input.edges.length >= 1200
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
      setSettled({ scope, input, routes: event.data })
    }
    worker.postMessage(input)
    return () => {
      worker.onmessage = null
      worker.terminate()
    }
  }, [scope, input, dense])

  return useMemo(() => {
    if (!dense) return { ...input, routes: routeDiagramEdges(input.nodes, input.edges) }
    const reference = settled?.scope === scope ? { ...settled.input, routes: settled.routes } : undefined
    const routes = reference && settled?.input === input ? reference.routes : previewDiagramRoutes(input, reference)
    return { ...input, routes }
  }, [scope, input, dense, settled])
}
