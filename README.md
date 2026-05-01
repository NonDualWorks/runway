# Runway — AI Pipeline Composer

Runway is an open-source pipeline composition engine. Platform engineers author
**constructs** (reusable workflow patterns); developers consume them via
**bindings** (team-specific overrides). The **synthesizer** produces CI config,
Dagger module scaffolds, and animation data for visual confirmation.

## Quick start

```bash
# Run tests
node --test test/synth.test.js

# Use programmatically
node -e "
  import construct from './constructs/java-lib-publish.js'
  import { synth } from './src/synth.js'

  const binding = {
    team: 'payments',
    color: '#10b981',
    params: {
      groupId: 'com.acme',
      artifactId: 'payment-sdk',
      repoUrl: 'git@github.com:acme/payment-sdk.git',
      artifactoryUrl: 'https://acme.jfrog.io/artifactory',
    },
  }

  const outputs = synth(construct, binding)
  console.log(outputs.concourse)
"
```

## Architecture

```
PE → Construct@version → Catalog
                           ↓
Dev → Binding (construct ref + overrides)
                           ↓
Synthesizer → pipeline.yml  (fly validate = true)
            → dagger/       (module scaffolds)
            → viz.json      (animation data → pipeline-viz)
```

## Project structure

```
runway/
  src/
    tokens.js           Timing tokens (shared with pipeline-viz)
    construct.js        Construct schema + validation
    binding.js          Binding resolution (construct + overrides → config)
    synth.js            Synthesizer engine (orchestrates targets)
    targets/
      concourse.js      Concourse YAML target
  constructs/
    java-lib-publish.js First construct (17 jobs, 2 zones)
  test/
    synth.test.js       Synthesizer tests
```

## Timing tokens

| Token | Duration | Typical use |
|-------|----------|-------------|
| `flash` | 400ms | trigger, notify, get resource |
| `quick` | 800ms | simple task, status post |
| `steady` | 1400ms | build, publish, changelog |
| `slow` | 2200ms | test suite, compile+test |
| `crawl` | 3000ms | security scan, heavy analysis |

## License

MIT
