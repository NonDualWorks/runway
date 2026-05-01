/**
 * synth.js — Synthesizer engine
 *
 * Orchestrates construct + binding → target outputs.
 * Pluggable target architecture: concourse, github-actions, etc.
 */

import { resolveBinding } from './binding.js'
import { synthConcourse } from './targets/concourse.js'

/**
 * Synthesize outputs from a construct + binding.
 *
 * @param {Object} construct — construct definition
 * @param {Object} binding — binding (team params + overrides)
 * @param {string[]} targets — output targets (default: ['concourse'])
 * @returns {Object} — { concourse, viz, dagger }
 */
export function synth(construct, binding, targets = ['concourse']) {
  const resolved = resolveBinding(construct, binding)
  const outputs = {}

  for (const target of targets) {
    if (target === 'concourse') {
      outputs.concourse = synthConcourse(resolved)
    }
    // future: 'github-actions', 'gitlab-ci'
  }

  outputs.viz = synthViz(resolved)
  outputs.dagger = synthDagger(resolved)

  return outputs
}

/**
 * Generate viz.json shape for pipeline-viz from resolved config.
 * This is the same shape consumed by <pipeline-viz> component.
 */
export function synthViz(resolved) {
  return {
    name: resolved.name,
    team: resolved.team,
    color: resolved.color,
    zones: resolved.zones,
    jobs: resolved.jobs.map(job => ({
      name: job.name,
      ...(job.zone && { zone: job.zone }),
      ...(job.timing && { timing: job.timing }),
      ...(job.duration && { duration: job.duration }),
      ...(job.parallelGroup && { parallelGroup: job.parallelGroup }),
      ...(job.fanOutGroup && { fanOutGroup: job.fanOutGroup }),
      ...(job.row !== undefined && { row: job.row }),
      ...(job.depends_on && { depends_on: job.depends_on }),
      ...(job.gate && { gate: job.gate }),
      ...(job.gateTiming && { gateTiming: job.gateTiming }),
      ...(job.gateDelay && { gateDelay: job.gateDelay }),
      ...(job.gateActor && { gateActor: job.gateActor }),
      ...(job.gateActorColor && { gateActorColor: job.gateActorColor }),
      ...(job.failAtStep !== undefined && { failAtStep: job.failAtStep }),
      ...(job.triggeredByFailure && { triggeredByFailure: job.triggeredByFailure }),
      steps: (job.steps || []).map(step => ({
        label: step.label,
        type: step.type,
        ...(step.resource_type && { resource_type: step.resource_type }),
      })),
    })),
  }
}

/**
 * Generate Dagger module scaffolds from resolved config.
 */
export function synthDagger(resolved) {
  if (!resolved.dagger?.modules) return { modules: {} }

  const modules = {}
  for (const [name, mod] of Object.entries(resolved.dagger.modules)) {
    modules[name] = {
      name,
      description: mod.description,
      image: mod.image,
      functions: mod.functions,
      path: `dagger/${name}/`,
      mainFile: `dagger/${name}/main.go`,
    }
  }

  return { modules }
}
