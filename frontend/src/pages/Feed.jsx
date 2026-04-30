import { useState, useEffect, useCallback } from 'react'
import JobCard from '../components/JobCard'
import { getJobs, triggerSweep, getSearchRuns, getPreferences } from '../lib/api'

export default function Feed() {
  const [jobs, setJobs]               = useState([])
  const [loading, setLoading]         = useState(true)
  const [sweeping, setSweeping]       = useState(false)
  const [sweepResult, setSweepResult] = useState(null)
  const [minScore, setMinScore]       = useState(null)   // null until prefs loaded
  const [source, setSource]           = useState('all')
  const [runFilter, setRunFilter]     = useState('all')   // 'all' | 'latest' | '7d' | '30d'
  const [latestRunId, setLatestRunId] = useState(null)
  const [error, setError]             = useState(null)

  // Load score_threshold from preferences + latest run_id on mount
  useEffect(() => {
    getPreferences()
      .then(p => setMinScore(p.score_threshold ?? 60))
      .catch(() => setMinScore(60))

    getSearchRuns(1).then(d => {
      const runs = d.runs || []
      const sweep = runs.find(r => r.type === 'sweep' || r.type === 'rescore')
      if (sweep) setLatestRunId(sweep.id)
    }).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    if (minScore === null) return   // wait until score_threshold is loaded from prefs
    setLoading(true); setError(null)
    try {
      const data = await getJobs({ min_score: minScore, limit: 200 })
      let list = data.jobs || []

      if (source !== 'all') list = list.filter(j => j.source === source)

      if (runFilter === 'latest' && latestRunId) {
        list = list.filter(j => j.last_scored_run_id === latestRunId || j.first_seen_run_id === latestRunId)
      } else if (runFilter === '7d') {
        const cutoff = Date.now() - 7 * 86400000
        list = list.filter(j => new Date(j.fetched_at || j.last_scored_at || 0) >= cutoff)
      } else if (runFilter === '30d') {
        const cutoff = Date.now() - 30 * 86400000
        list = list.filter(j => new Date(j.fetched_at || j.last_scored_at || 0) >= cutoff)
      }

      setJobs(list)
    } catch {
      setError('Could not reach the backend. Is it running on :8000?')
    } finally {
      setLoading(false)
    }
  }, [minScore, source, runFilter, latestRunId])

  useEffect(() => { load() }, [load])

  async function sweep() {
    setSweeping(true); setSweepResult(null)
    try {
      const r = await triggerSweep('manual')
      if (r.run_id) setLatestRunId(r.run_id)
      setSweepResult(r)
      await load()
    } catch {
      setSweepResult({ error: 'Sweep failed — check backend terminal.' })
    } finally {
      setSweeping(false)
    }
  }

  function dismiss(id) { setJobs(prev => prev.filter(j => j.id !== id)) }

  const counts = jobs.reduce((a, j) => ({ ...a, [j.source]: (a[j.source] || 0) + 1 }), {})
  const above80 = jobs.filter(j => j.ai_score >= 80).length
  const above60 = jobs.filter(j => j.ai_score >= 60 && j.ai_score < 80).length

  // Determine label for each job
  function getLabel(job) {
    if (!job.first_seen_run_id) return null
    if (job.first_seen_run_id === job.last_scored_run_id) return 'new'
    return 'rescored'
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Your Feed 🌸</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            {loading ? 'Loading…' : `${jobs.length} jobs found · ${above80} strong matches · ${above60} good matches`}
          </p>
        </div>
        <button
          onClick={sweep}
          disabled={sweeping}
          className="flex items-center gap-2 bg-pink-500 hover:bg-pink-400 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 rounded-xl shadow-sm transition-colors"
        >
          {sweeping ? <><span className="animate-spin inline-block">✦</span> Searching…</> : '✦ Find New Jobs'}
        </button>
      </div>

      {/* Sweep banner */}
      {sweepResult && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-medium ${
          sweepResult.error
            ? 'bg-red-50 text-red-500 border border-red-100'
            : 'bg-pink-50 text-pink-600 border border-pink-100'
        }`}>
          {sweepResult.error ?? (
            <>✦ Found <b>{sweepResult.fetched}</b> listings — <b>{sweepResult.new}</b> new, <b>{sweepResult.scored}</b> scored, <b>{sweepResult.above_threshold}</b> above your threshold.</>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-6 bg-white border border-pink-100 rounded-2xl px-4 py-3 shadow-card">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400 uppercase tracking-wide">Show</span>
          <select
            value={runFilter}
            onChange={e => setRunFilter(e.target.value)}
            className="bg-pink-50 border border-pink-100 text-gray-700 text-sm rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-pink-300"
          >
            <option value="all">All time</option>
            <option value="latest">Latest run</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400 uppercase tracking-wide">Min match</span>
          <select
            value={minScore ?? 60}
            onChange={e => setMinScore(Number(e.target.value))}
            className="bg-pink-50 border border-pink-100 text-gray-700 text-sm rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-pink-300"
          >
            <option value={0}>Show all</option>
            <option value={50}>50%+</option>
            <option value={60}>60%+</option>
            <option value={70}>70%+</option>
            <option value={80}>80%+</option>
            <option value={90}>90%+</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400 uppercase tracking-wide">Source</span>
          <select
            value={source}
            onChange={e => setSource(e.target.value)}
            className="bg-pink-50 border border-pink-100 text-gray-700 text-sm rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-pink-300"
          >
            <option value="all">All sources</option>
            <option value="linkedin">LinkedIn ({counts.linkedin || 0})</option>
            <option value="adzuna">Adzuna ({counts.adzuna || 0})</option>
            <option value="remotive">Remotive ({counts.remotive || 0})</option>
            <option value="hn_jobs">HN Jobs ({counts.hn_jobs || 0})</option>
            <option value="hn_hiring">HN Hiring ({counts.hn_hiring || 0})</option>
          </select>
        </div>
        {/* Score breakdown pills */}
        <div className="ml-auto flex gap-2">
          <span className="text-xs bg-emerald-50 text-emerald-600 border border-emerald-100 px-2.5 py-1 rounded-full">
            🟢 {above80} strong
          </span>
          <span className="text-xs bg-pink-50 text-pink-500 border border-pink-100 px-2.5 py-1 rounded-full">
            🌸 {above60} good
          </span>
        </div>
      </div>

      {/* Grid */}
      {error ? (
        <div className="text-center py-20">
          <p className="text-red-400 mb-2">{error}</p>
          <code className="text-xs text-gray-400">cd jessi/backend && uvicorn main:app --reload</code>
        </div>
      ) : loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-white border border-pink-100 rounded-2xl p-5 h-48 animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="text-center py-24">
          <div className="text-5xl mb-4">🌸</div>
          <p className="text-gray-500 text-lg font-medium mb-1">No jobs yet</p>
          <p className="text-gray-400 text-sm mb-6">Hit the button to run your first search sweep.</p>
          <button
            onClick={sweep}
            disabled={sweeping}
            className="bg-pink-500 hover:bg-pink-400 text-white font-semibold px-6 py-2.5 rounded-xl shadow-sm transition-colors"
          >
            {sweeping ? 'Searching…' : '✦ Find New Jobs'}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {jobs.map(job => <JobCard key={job.id} job={job} label={getLabel(job)} onAction={dismiss} />)}
        </div>
      )}
    </div>
  )
}
