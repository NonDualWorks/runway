/**
 * java-lib-publish.js — First construct definition
 *
 * Java library build, test, publish with PR review and release workflow.
 * 17 jobs across 2 zones (PR + Release).
 */

const javaLibPublish = {
  name: 'java-lib-publish',
  version: '1.0.0',
  description: 'Java library build, test, publish with PR review and release workflow',
  author: 'platform-team',

  params: {
    groupId:        { type: 'string', required: true, description: 'Maven groupId' },
    artifactId:     { type: 'string', required: true, description: 'Maven artifactId' },
    javaVersion:    { type: 'string', default: '17', description: 'Java version' },
    gradleVersion:  { type: 'string', default: '8.5', description: 'Gradle version' },
    scanPolicy:     { type: 'enum', values: ['gate', 'warn'], default: 'gate', description: 'Security scan policy' },
    repoUrl:        { type: 'string', required: true, description: 'Git repo URL' },
    artifactoryUrl: { type: 'string', required: true, description: 'Artifactory URL' },
    snapshotRepo:   { type: 'string', default: 'libs-snapshot-local', description: 'Snapshot repository name' },
    releaseRepo:    { type: 'string', default: 'libs-release-local', description: 'Release repository name' },
    slackChannel:   { type: 'string', default: '#releases', description: 'Slack notification channel' },
    executionMode:  { type: 'enum', values: ['hitl', 'afk'], default: 'hitl', description: 'Human-in-the-loop or fully automated' },
  },

  zones: [
    { id: 'pr', label: 'PR \u2014 Feature Branch', color: '#38bdf8' },
    { id: 'release', label: 'Release \u2014 Main Branch', color: '#10b981' },
  ],

  dagger: {
    modules: {
      gradle: {
        description: 'Gradle build and test operations',
        functions: ['build', 'test', 'publish', 'checkstyle', 'spotbugs'],
        image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
      },
      security: {
        description: 'Security scanning',
        functions: ['scan', 'report'],
        image: 'aquasec/trivy:latest',
      },
      git: {
        description: 'Git operations',
        functions: ['tag', 'push', 'rebase-check'],
        image: 'alpine/git:latest',
      },
      semver: {
        description: 'Semantic versioning',
        functions: ['determine-bump', 'set-version'],
        image: 'node:lts-alpine',
      },
      changelog: {
        description: 'Changelog generation',
        functions: ['generate'],
        image: 'node:lts-alpine',
      },
    },
  },

  jobs: [
    // ── PR ZONE ──────────────────────────────────────────────

    {
      name: 'pr-triggered',
      zone: 'pr',
      timing: 'flash',
      steps: [
        { type: 'resource', label: 'get: source', resource_type: 'git' },
      ],
      concourse: {
        trigger: true,
        resource: 'source',
        branch: 'feature/*',
      },
    },

    {
      name: 'compile-and-test',
      zone: 'pr',
      timing: 'slow',
      parallelGroup: 'checks',
      row: 0,
      depends_on: ['pr-triggered'],
      steps: [
        { type: 'task', label: 'task: gradle build', dagger: { module: 'gradle', fn: 'build' } },
        { type: 'task', label: 'task: unit tests', dagger: { module: 'gradle', fn: 'test' } },
        { type: 'task', label: 'task: test report', dagger: { module: 'gradle', fn: 'test' } },
      ],
      concourse: {
        task_image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
      },
    },

    {
      name: 'code-quality',
      zone: 'pr',
      timing: 'steady',
      parallelGroup: 'checks',
      row: 1,
      depends_on: ['pr-triggered'],
      steps: [
        { type: 'task', label: 'task: checkstyle', dagger: { module: 'gradle', fn: 'checkstyle' } },
        { type: 'task', label: 'task: spotbugs', dagger: { module: 'gradle', fn: 'spotbugs' } },
      ],
      concourse: {
        task_image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
      },
    },

    {
      name: 'publish-snapshot',
      zone: 'pr',
      timing: 'steady',
      depends_on: ['compile-and-test', 'code-quality'],
      steps: [
        { type: 'task', label: 'task: gradle publish', dagger: { module: 'gradle', fn: 'publish' } },
        { type: 'resource', label: 'put: snapshot-jar', resource_type: 's3' },
      ],
      concourse: {
        task_image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
        put_resource: 'snapshot-jar',
      },
    },

    {
      name: 'report-status',
      zone: 'pr',
      timing: 'flash',
      parallelGroup: 'verify',
      row: 0,
      depends_on: ['publish-snapshot'],
      steps: [
        { type: 'task', label: 'task: POST status \u2192 SCM' },
      ],
    },

    {
      name: 'security-scan',
      zone: 'pr',
      timing: 'crawl',
      parallelGroup: 'verify',
      row: 1,
      depends_on: ['publish-snapshot'],
      steps: [
        { type: 'task', label: 'task: trigger scan API', dagger: { module: 'security', fn: 'scan' } },
        { type: 'task', label: 'task: poll results', dagger: { module: 'security', fn: 'report' } },
      ],
    },

    {
      name: 'review-gate',
      zone: 'pr',
      timing: 'quick',
      gate: 'approval',
      gateTiming: 'slow',
      gateActor: 'Reviewers',
      gateActorColor: '#f472b6',
      depends_on: ['report-status', 'security-scan'],
      steps: [
        { type: 'gate', label: 'gate: code review' },
        { type: 'task', label: 'task: review checklist' },
      ],
    },

    {
      name: 'consumer-test',
      zone: 'pr',
      timing: 'slow',
      depends_on: ['review-gate'],
      steps: [
        { type: 'resource', label: 'get: snapshot-jar', resource_type: 's3' },
        { type: 'task', label: 'task: include in downstream' },
        { type: 'task', label: 'task: gradle test', dagger: { module: 'gradle', fn: 'test' } },
      ],
    },

    {
      name: 'merge-approval',
      zone: 'pr',
      timing: 'quick',
      gate: 'approval',
      gateTiming: 'steady',
      gateActor: 'CODEOWNERS',
      gateActorColor: '#60a5fa',
      depends_on: ['consumer-test'],
      steps: [
        { type: 'gate', label: 'gate: team approval' },
      ],
    },

    // ── RELEASE ZONE ─────────────────────────────────────────

    {
      name: 'merge-triggered',
      zone: 'release',
      timing: 'flash',
      depends_on: ['merge-approval'],
      steps: [
        { type: 'resource', label: 'get: source (main)', resource_type: 'git' },
      ],
      concourse: {
        trigger: true,
        resource: 'source-main',
        branch: 'main',
      },
    },

    {
      name: 'rebase-check',
      zone: 'release',
      timing: 'quick',
      depends_on: ['merge-triggered'],
      steps: [
        { type: 'task', label: 'task: check rebase needed', dagger: { module: 'git', fn: 'rebase-check' } },
        { type: 'task', label: 'task: fast-forward merge' },
      ],
    },

    {
      name: 'release-build',
      zone: 'release',
      timing: 'slow',
      parallelGroup: 'release-prep',
      row: 0,
      depends_on: ['rebase-check'],
      steps: [
        { type: 'task', label: 'task: gradle build', dagger: { module: 'gradle', fn: 'build' } },
        { type: 'task', label: 'task: full test suite', dagger: { module: 'gradle', fn: 'test' } },
      ],
      concourse: {
        task_image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
      },
    },

    {
      name: 'changelog',
      zone: 'release',
      timing: 'quick',
      parallelGroup: 'release-prep',
      row: 1,
      depends_on: ['rebase-check'],
      steps: [
        { type: 'task', label: 'task: generate changelog', dagger: { module: 'changelog', fn: 'generate' } },
      ],
    },

    {
      name: 'set-semver',
      zone: 'release',
      timing: 'flash',
      depends_on: ['release-build', 'changelog'],
      steps: [
        { type: 'task', label: 'task: determine bump', dagger: { module: 'semver', fn: 'determine-bump' } },
        { type: 'task', label: 'task: set version', dagger: { module: 'semver', fn: 'set-version' } },
      ],
    },

    {
      name: 'publish-release',
      zone: 'release',
      timing: 'steady',
      depends_on: ['set-semver'],
      steps: [
        { type: 'task', label: 'task: gradle publish', dagger: { module: 'gradle', fn: 'publish' } },
        { type: 'resource', label: 'put: release-jar', resource_type: 's3' },
      ],
      concourse: {
        task_image: 'gradle:{{params.gradleVersion}}-jdk{{params.javaVersion}}',
        put_resource: 'release-jar',
      },
    },

    {
      name: 'notify-teams',
      zone: 'release',
      timing: 'flash',
      fanOutGroup: 'post-release',
      row: 0,
      depends_on: ['publish-release'],
      steps: [
        { type: 'resource', label: 'put: slack', resource_type: 'notify' },
      ],
    },

    {
      name: 'tag-release',
      zone: 'release',
      timing: 'quick',
      fanOutGroup: 'post-release',
      row: 1,
      depends_on: ['publish-release'],
      steps: [
        { type: 'task', label: 'task: git tag', dagger: { module: 'git', fn: 'tag' } },
        { type: 'task', label: 'task: push tag', dagger: { module: 'git', fn: 'push' } },
      ],
    },
  ],
}

export default javaLibPublish
