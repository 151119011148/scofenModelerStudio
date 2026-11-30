import { routeDiagramEdges, type RoutingInput } from './edgeRouting'

self.addEventListener('message', (event: MessageEvent<RoutingInput>) => {
  const { nodes, edges } = event.data
  self.postMessage(routeDiagramEdges(nodes, edges))
})
