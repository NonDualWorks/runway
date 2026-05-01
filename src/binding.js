/**
 * binding.js — Binding resolution
 *
 * A binding = construct@version + team-specific overrides.
 * resolveBinding() merges construct defaults with binding params
 * to produce a fully resolved configuration.
 */

/**
 * Resolve a binding against a construct definition.
 * Returns a merged config with all params resolved and defaults applied.
 *
 * @param {Object} construct — the construct definition
 * @param {Object} binding — the binding (team params + overrides)
 * @returns {Object} — resolved config
 */
export function resolveBinding(construct, binding) {
  const errors = []

  // Resolve params: binding overrides > construct defaults > required check
  const resolvedParams = {}
  for (const [key, paramDef] of Object.entries(construct.params || {})) {
    const value = binding.params?.[key] ?? paramDef.default

    if (value === undefined && paramDef.required) {
      errors.push(`Missing required param: '${key}'`)
      continue
    }

    if (value !== undefined) {
      // Type validation
      if (paramDef.type === 'enum' && paramDef.values && !paramDef.values.includes(value)) {
        errors.push(`Param '${key}': value '${value}' not in allowed values: ${paramDef.values.join(', ')}`)
      }
      resolvedParams[key] = value
    }
  }

  if (errors.length > 0) {
    throw new Error(`Binding resolution failed:\n  ${errors.join('\n  ')}`)
  }

  // Template substitution in jobs — replace {{params.xxx}} with resolved values
  const resolvedJobs = construct.jobs.map(job => resolveTemplates(job, resolvedParams))
  const resolvedZones = (construct.zones || []).map(z => resolveTemplates(z, resolvedParams))

  return {
    name: construct.name,
    version: construct.version,
    description: construct.description,
    author: construct.author,
    team: binding.team,
    color: binding.color || '#10b981',
    params: resolvedParams,
    zones: resolvedZones,
    jobs: resolvedJobs,
    dagger: construct.dagger ? resolveTemplates(construct.dagger, resolvedParams) : undefined,
  }
}

/**
 * Recursively resolve {{params.xxx}} templates in an object.
 */
function resolveTemplates(obj, params) {
  if (typeof obj === 'string') {
    return obj.replace(/\{\{params\.(\w+)\}\}/g, (_, key) => {
      return params[key] !== undefined ? String(params[key]) : `{{params.${key}}}`
    })
  }
  if (Array.isArray(obj)) {
    return obj.map(item => resolveTemplates(item, params))
  }
  if (obj && typeof obj === 'object') {
    const result = {}
    for (const [key, value] of Object.entries(obj)) {
      result[key] = resolveTemplates(value, params)
    }
    return result
  }
  return obj
}
