/**
 * construct.js — Construct schema definition + validation
 *
 * A construct is a plain JS object (declarative, not imperative) that defines
 * a reusable workflow pattern. PE authors constructs; developers consume them
 * via bindings.
 */

import { TIMING_TOKENS } from './tokens.js'

const PARAM_TYPES = ['string', 'number', 'boolean', 'enum']

/**
 * Validate a construct definition.
 * Returns { valid: true } or { valid: false, errors: string[] }
 */
export function validateConstruct(construct) {
  const errors = []

  // Required top-level fields
  if (!construct.name) errors.push('Missing required field: name')
  if (!construct.version) errors.push('Missing required field: version')
  if (!construct.params || typeof construct.params !== 'object') {
    errors.push('Missing required field: params (must be an object)')
  }
  if (!Array.isArray(construct.jobs) || construct.jobs.length === 0) {
    errors.push('Missing required field: jobs (must be a non-empty array)')
  }

  // Validate params
  if (construct.params) {
    for (const [key, param] of Object.entries(construct.params)) {
      if (!param.type) {
        errors.push(`Param '${key}': missing type`)
      } else if (!PARAM_TYPES.includes(param.type)) {
        errors.push(`Param '${key}': invalid type '${param.type}' (must be one of: ${PARAM_TYPES.join(', ')})`)
      }
      if (param.type === 'enum' && (!Array.isArray(param.values) || param.values.length === 0)) {
        errors.push(`Param '${key}': enum type requires non-empty 'values' array`)
      }
    }
  }

  // Validate zones (if present)
  if (construct.zones) {
    if (!Array.isArray(construct.zones)) {
      errors.push('zones must be an array')
    } else {
      const zoneIds = new Set()
      for (const zone of construct.zones) {
        if (!zone.id) errors.push('Zone missing required field: id')
        if (zoneIds.has(zone.id)) errors.push(`Duplicate zone id: '${zone.id}'`)
        zoneIds.add(zone.id)
      }
    }
  }

  // Validate jobs
  if (Array.isArray(construct.jobs)) {
    const jobNames = new Set()
    const zoneIds = new Set((construct.zones || []).map(z => z.id))

    for (const job of construct.jobs) {
      if (!job.name) {
        errors.push('Job missing required field: name')
        continue
      }
      if (jobNames.has(job.name)) {
        errors.push(`Duplicate job name: '${job.name}'`)
      }
      jobNames.add(job.name)

      // Validate timing token
      if (job.timing && !TIMING_TOKENS[job.timing]) {
        errors.push(`Job '${job.name}': invalid timing token '${job.timing}' (must be one of: ${Object.keys(TIMING_TOKENS).join(', ')})`)
      }
      if (job.gateTiming && !TIMING_TOKENS[job.gateTiming]) {
        errors.push(`Job '${job.name}': invalid gateTiming token '${job.gateTiming}'`)
      }

      // Validate zone reference
      if (job.zone && zoneIds.size > 0 && !zoneIds.has(job.zone)) {
        errors.push(`Job '${job.name}': references unknown zone '${job.zone}'`)
      }

      // Validate depends_on references
      if (job.depends_on) {
        for (const dep of job.depends_on) {
          if (!construct.jobs.some(j => j.name === dep)) {
            errors.push(`Job '${job.name}': depends_on references unknown job '${dep}'`)
          }
        }
      }

      // Validate steps
      if (job.steps && !Array.isArray(job.steps)) {
        errors.push(`Job '${job.name}': steps must be an array`)
      }
    }
  }

  return errors.length === 0
    ? { valid: true }
    : { valid: false, errors }
}
