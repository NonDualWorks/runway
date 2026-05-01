/**
 * synth.test.js — Synthesizer tests
 *
 * Run: node --test test/synth.test.js
 */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import javaLibPublish from '../constructs/java-lib-publish.js'
import { validateConstruct } from '../src/construct.js'
import { resolveBinding } from '../src/binding.js'
import { synth, synthViz, synthDagger } from '../src/synth.js'
import { TIMING_TOKENS, resolveMs } from '../src/tokens.js'

// ── Sample binding ──────────────────────────────────────────────
const sampleBinding = {
  construct: 'java-lib-publish@1.0.0',
  team: 'payments',
  color: '#10b981',
  params: {
    groupId: 'com.acme',
    artifactId: 'payment-sdk',
    repoUrl: 'git@github.com:acme/payment-sdk.git',
    artifactoryUrl: 'https://acme.jfrog.io/artifactory',
    javaVersion: '21',
    scanPolicy: 'warn',
  },
}

// ── Token tests ─────────────────────────────────────────────────
describe('Timing tokens', () => {
  it('has all 5 token levels', () => {
    assert.equal(Object.keys(TIMING_TOKENS).length, 5)
    assert.equal(TIMING_TOKENS.flash, 400)
    assert.equal(TIMING_TOKENS.quick, 800)
    assert.equal(TIMING_TOKENS.steady, 1400)
    assert.equal(TIMING_TOKENS.slow, 2200)
    assert.equal(TIMING_TOKENS.crawl, 3000)
  })

  it('resolveMs handles string tokens', () => {
    assert.equal(resolveMs('slow'), 2200)
    assert.equal(resolveMs('flash'), 400)
  })

  it('resolveMs handles raw numbers', () => {
    assert.equal(resolveMs(1750), 1750)
  })

  it('resolveMs returns fallback for unknown', () => {
    assert.equal(resolveMs('unknown'), 1000)
    assert.equal(resolveMs('unknown', 500), 500)
  })
})

// ── Construct validation ────────────────────────────────────────
describe('Construct validation', () => {
  it('validates java-lib-publish construct', () => {
    const result = validateConstruct(javaLibPublish)
    assert.equal(result.valid, true, `Errors: ${result.errors?.join(', ')}`)
  })

  it('has 17 jobs', () => {
    assert.equal(javaLibPublish.jobs.length, 17)
  })

  it('has 2 zones', () => {
    assert.equal(javaLibPublish.zones.length, 2)
    assert.equal(javaLibPublish.zones[0].id, 'pr')
    assert.equal(javaLibPublish.zones[1].id, 'release')
  })

  it('rejects construct without name', () => {
    const result = validateConstruct({ version: '1.0', params: {}, jobs: [{ name: 'a' }] })
    assert.equal(result.valid, false)
    assert.ok(result.errors.some(e => e.includes('name')))
  })

  it('rejects construct without jobs', () => {
    const result = validateConstruct({ name: 'x', version: '1.0', params: {} })
    assert.equal(result.valid, false)
  })

  it('rejects invalid timing token', () => {
    const construct = {
      name: 'test', version: '1.0', params: {},
      jobs: [{ name: 'a', timing: 'invalid-token' }],
    }
    const result = validateConstruct(construct)
    assert.equal(result.valid, false)
    assert.ok(result.errors.some(e => e.includes('timing')))
  })

  it('rejects duplicate job names', () => {
    const construct = {
      name: 'test', version: '1.0', params: {},
      jobs: [{ name: 'a' }, { name: 'a' }],
    }
    const result = validateConstruct(construct)
    assert.equal(result.valid, false)
    assert.ok(result.errors.some(e => e.includes('Duplicate')))
  })
})

// ── Binding resolution ──────────────────────────────────────────
describe('Binding resolution', () => {
  it('resolves binding with defaults', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    assert.equal(resolved.name, 'java-lib-publish')
    assert.equal(resolved.team, 'payments')
    assert.equal(resolved.params.javaVersion, '21')
    assert.equal(resolved.params.gradleVersion, '8.5') // default
    assert.equal(resolved.params.snapshotRepo, 'libs-snapshot-local') // default
  })

  it('resolves templates in jobs', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const compileJob = resolved.jobs.find(j => j.name === 'compile-and-test')
    assert.ok(compileJob.concourse.task_image.includes('jdk21'))
    assert.ok(compileJob.concourse.task_image.includes('8.5'))
  })

  it('resolves templates in dagger modules', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    assert.ok(resolved.dagger.modules.gradle.image.includes('jdk21'))
  })

  it('throws on missing required param', () => {
    assert.throws(() => {
      resolveBinding(javaLibPublish, { team: 'x', params: {} })
    }, /Missing required param/)
  })

  it('throws on invalid enum value', () => {
    assert.throws(() => {
      resolveBinding(javaLibPublish, {
        team: 'x',
        params: {
          ...sampleBinding.params,
          scanPolicy: 'invalid',
        },
      })
    }, /not in allowed values/)
  })
})

// ── Viz synthesis ───────────────────────────────────────────────
describe('synthViz', () => {
  it('produces valid viz.json shape', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const viz = synthViz(resolved)

    assert.equal(viz.name, 'java-lib-publish')
    assert.equal(viz.team, 'payments')
    assert.equal(viz.color, '#10b981')
    assert.equal(viz.zones.length, 2)
    assert.equal(viz.jobs.length, 17)
  })

  it('preserves job fields for pipeline-viz', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const viz = synthViz(resolved)

    const compile = viz.jobs.find(j => j.name === 'compile-and-test')
    assert.equal(compile.zone, 'pr')
    assert.equal(compile.timing, 'slow')
    assert.equal(compile.parallelGroup, 'checks')
    assert.equal(compile.row, 0)
    assert.deepEqual(compile.depends_on, ['pr-triggered'])
    assert.equal(compile.steps.length, 3)
  })

  it('preserves gate fields', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const viz = synthViz(resolved)

    const gate = viz.jobs.find(j => j.name === 'review-gate')
    assert.equal(gate.gate, 'approval')
    assert.equal(gate.gateTiming, 'slow')
    assert.equal(gate.gateActor, 'Reviewers')
    assert.equal(gate.gateActorColor, '#f472b6')
  })

  it('preserves fan-out fields', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const viz = synthViz(resolved)

    const notify = viz.jobs.find(j => j.name === 'notify-teams')
    assert.equal(notify.fanOutGroup, 'post-release')
    assert.equal(notify.row, 0)
  })
})

// ── Dagger synthesis ────────────────────────────────────────────
describe('synthDagger', () => {
  it('produces module scaffolds', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const dagger = synthDagger(resolved)

    assert.ok(dagger.modules.gradle)
    assert.ok(dagger.modules.security)
    assert.ok(dagger.modules.git)
    assert.ok(dagger.modules.semver)
    assert.ok(dagger.modules.changelog)
  })

  it('resolves image templates', () => {
    const resolved = resolveBinding(javaLibPublish, sampleBinding)
    const dagger = synthDagger(resolved)

    assert.ok(dagger.modules.gradle.image.includes('jdk21'))
  })
})

// ── Full synth ──────────────────────────────────────────────────
describe('synth (full pipeline)', () => {
  it('produces concourse, viz, and dagger outputs', () => {
    const outputs = synth(javaLibPublish, sampleBinding)

    assert.ok(outputs.concourse, 'Missing concourse output')
    assert.ok(outputs.viz, 'Missing viz output')
    assert.ok(outputs.dagger, 'Missing dagger output')
  })

  it('concourse output is a non-empty string', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.equal(typeof outputs.concourse, 'string')
    assert.ok(outputs.concourse.length > 100)
  })

  it('concourse output contains header comment', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('Generated by Runway'))
    assert.ok(outputs.concourse.includes('java-lib-publish@1.0.0'))
    assert.ok(outputs.concourse.includes('payments'))
  })

  it('concourse output has resources section', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('resources:'))
    assert.ok(outputs.concourse.includes('name: source'))
  })

  it('concourse output has all 17 jobs', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    // Count jobs in the jobs: section (indented with plan:)
    const jobNames = javaLibPublish.jobs.map(j => j.name)
    for (const name of jobNames) {
      assert.ok(outputs.concourse.includes(`- name: ${name}`), `Missing job: ${name}`)
    }
  })

  it('concourse output has passed dependencies', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('passed:'))
    assert.ok(outputs.concourse.includes('- pr-triggered'))
  })

  it('concourse output has groups from zones', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('groups:'))
    assert.ok(outputs.concourse.includes('name: pr'))
    assert.ok(outputs.concourse.includes('name: release'))
  })

  it('concourse output has dagger run commands', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('dagger'))
    assert.ok(outputs.concourse.includes('call'))
  })

  it('concourse output resolves image templates', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.concourse.includes('jdk21'))
    assert.ok(outputs.concourse.includes('8.5'))
  })

  it('viz output matches pipeline-viz shape', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.equal(outputs.viz.jobs.length, 17)
    assert.equal(outputs.viz.zones.length, 2)
    assert.equal(outputs.viz.team, 'payments')
  })

  it('dagger output has expected modules', () => {
    const outputs = synth(javaLibPublish, sampleBinding)
    assert.ok(outputs.dagger.modules.gradle)
    assert.ok(outputs.dagger.modules.security)
    assert.equal(Object.keys(outputs.dagger.modules).length, 5)
  })
})
