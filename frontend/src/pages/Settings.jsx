import { useState, useEffect } from 'react'
import { getPreferences, updatePreferences, rescoreJobs, clearFeed, getSearchRuns } from '../lib/api'

// ── reusable sub-components ──────────────────────────────────────────────────

function SectionCard({ title, description, children }) {
  return (
    <div className="bg-white border border-pink-100 rounded-2xl p-6 shadow-card">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {description && <p className="text-sm text-gray-400 mt-0.5">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function TagList({ items, onRemove, color = 'pink' }) {
  const colors = {
    pink:  'bg-pink-50 text-pink-600 border-pink-200',
    green: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    red:   'bg-red-50 text-red-500 border-red-200',
    blue:  'bg-blue-50 text-blue-600 border-blue-200',
  }
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span
          key={item}
          className={`flex items-center gap-1 text-sm px-3 py-1 rounded-full border font-medium ${colors[color]}`}
        >
          {item}
          <button
            onClick={() => onRemove(item)}
            className="ml-0.5 opacity-60 hover:opacity-100 text-base leading-none"
            aria-label={`Remove ${item}`}
          >
            ×
          </button>
        </span>
      ))}
      {items.length === 0 && (
        <span className="text-sm text-gray-300 italic">None added yet</span>
      )}
    </div>
  )
}

function AddInput({ placeholder, onAdd, buttonLabel = 'Add' }) {
  const [val, setVal] = useState('')

  function submit() {
    const trimmed = val.trim()
    if (trimmed) { onAdd(trimmed); setVal('') }
  }

  return (
    <div className="flex gap-2 mt-3">
      <input
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && submit()}
        placeholder={placeholder}
        className="flex-1 border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                   focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 bg-pink-25"
      />
      <button
        onClick={submit}
        className="bg-pink-500 hover:bg-pink-400 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
      >
        {buttonLabel}
      </button>
    </div>
  )
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer select-none group">
      <div
        onClick={onChange}
        className={`relative w-10 h-6 rounded-full transition-colors ${checked ? 'bg-pink-500' : 'bg-gray-200'}`}
      >
        <div className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`} />
      </div>
      <span className="text-sm text-gray-700 group-hover:text-gray-900">{label}</span>
    </label>
  )
}

// ── token usage tab ──────────────────────────────────────────────────────────

const RUN_TYPE_LABEL = {
  sweep:   { label: 'Sweep',   color: 'bg-pink-50 text-pink-500 border-pink-200' },
  rescore: { label: 'Rescore', color: 'bg-blue-50 text-blue-500 border-blue-200' },
  clear:   { label: 'Clear',   color: 'bg-gray-100 text-gray-400 border-gray-200' },
}

function fmt(n) {
  if (n === undefined || n === null) return '—'
  return Number(n).toLocaleString()
}
function fmtCost(n) {
  if (n === undefined || n === null) return '—'
  return `$${Number(n).toFixed(4)}`
}
function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
}

function TokenBar({ label, value, max, color }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-gray-400 w-20 shrink-0">{label}</span>
      <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
        <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500 w-14 text-right tabular-nums">{fmt(value)}</span>
    </div>
  )
}

function RunRow({ run }) {
  const [open, setOpen] = useState(false)
  const meta  = RUN_TYPE_LABEL[run.type] || { label: run.type, color: 'bg-gray-100 text-gray-400 border-gray-200' }
  const s     = run.stats || {}
  const score = s.scoring || s
  const tok   = score?.token_usage

  const hasTokens = tok && (tok.input || tok.output)

  return (
    <div className="border border-pink-100 rounded-2xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-pink-25 transition-colors text-left"
      >
        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${meta.color}`}>
          {meta.label}
        </span>
        <span className="text-sm text-gray-700 flex-1">
          {fmtDate(run.created_at)}
        </span>
        {hasTokens && (
          <span className="text-sm font-semibold text-pink-500">
            {fmtCost(tok.total_cost_usd)}
          </span>
        )}
        {!hasTokens && run.type !== 'clear' && (
          <span className="text-xs text-gray-300 italic">older run</span>
        )}
        <span className="text-gray-300 text-xs ml-1">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="border-t border-pink-50 px-5 py-4 bg-gray-50 flex flex-col gap-4">
          {s.source_counts && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Sources</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(s.source_counts).map(([src, cnt]) => (
                  <span key={src} className="text-xs bg-white border border-gray-200 rounded-full px-2.5 py-1 text-gray-500">
                    {src}: <span className="font-semibold text-gray-700">{cnt}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {score?.total_input != null && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Scoring</p>
              <div className="grid grid-cols-3 gap-3">
                {[
                  ['Total jobs', score.total_input],
                  ['Qualified', score.passed_qualification],
                  ['Rejected by AI', score.rejected_by_qualifier],
                ].map(([lbl, val]) => (
                  <div key={lbl} className="bg-white rounded-xl border border-gray-200 p-3 text-center">
                    <p className="text-lg font-bold text-gray-800">{fmt(val)}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{lbl}</p>
                  </div>
                ))}
              </div>
              {score.avg_score != null && (
                <p className="text-xs text-gray-400 mt-2">Avg score: <span className="font-semibold text-gray-600">{score.avg_score}%</span></p>
              )}
            </div>
          )}

          {hasTokens && (
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Token Usage</p>
              <div className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col gap-2">
                {(() => {
                  const maxTok = Math.max(tok.input, tok.cache_write, tok.cache_read, tok.output, 1)
                  return (
                    <>
                      <TokenBar label="Input"       value={tok.input}       max={maxTok} color="bg-blue-300" />
                      <TokenBar label="Cache write"  value={tok.cache_write} max={maxTok} color="bg-purple-300" />
                      <TokenBar label="Cache read"   value={tok.cache_read}  max={maxTok} color="bg-emerald-300" />
                      <TokenBar label="Output"       value={tok.output}      max={maxTok} color="bg-orange-300" />
                    </>
                  )
                })()}
                <div className="border-t border-gray-100 mt-2 pt-2 flex justify-between items-center">
                  <span className="text-xs text-gray-400">Total cost</span>
                  <span className="text-base font-bold text-pink-500">{fmtCost(tok.total_cost_usd)}</span>
                </div>
              </div>
              {tok.cache_read > 0 && (
                <p className="text-xs text-gray-400 mt-1">
                  Cache saved ~<span className="text-emerald-500 font-medium">{fmtCost((tok.cache_read / 1_000_000) * (0.80 - 0.08))}</span> vs uncached pricing on {fmt(tok.cache_read)} cache-read tokens.
                </p>
              )}
            </div>
          )}

          {run.type === 'clear' && (
            <p className="text-sm text-gray-500">Archived <span className="font-semibold">{s.archived}</span> jobs.</p>
          )}
        </div>
      )}
    </div>
  )
}

function TokenUsageTab() {
  const [runs, setRuns]       = useState([])
  const [loading, setLoading] = useState(true)
  const [limit, setLimit]     = useState(10)

  useEffect(() => {
    setLoading(true)
    getSearchRuns(limit)
      .then(r => setRuns(r.runs || []))
      .finally(() => setLoading(false))
  }, [limit])

  const totals = runs.reduce((acc, run) => {
    const s   = run.stats || {}
    const tok = (s.scoring || s)?.token_usage
    if (!tok) return acc
    acc.input       += tok.input       || 0
    acc.output      += tok.output      || 0
    acc.cache_write += tok.cache_write || 0
    acc.cache_read  += tok.cache_read  || 0
    acc.cost        += tok.total_cost_usd || 0
    acc.runs++
    return acc
  }, { input: 0, output: 0, cache_write: 0, cache_read: 0, cost: 0, runs: 0 })

  return (
    <div className="flex flex-col gap-5">
      {totals.runs > 0 && (
        <div className="bg-white border border-pink-100 rounded-2xl p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
            Cumulative — last {limit} runs
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Total spent', fmtCost(totals.cost), 'text-pink-500'],
              ['Input tokens', fmt(totals.input), 'text-blue-500'],
              ['Cache reads', fmt(totals.cache_read), 'text-emerald-500'],
              ['Output tokens', fmt(totals.output), 'text-orange-500'],
            ].map(([lbl, val, cls]) => (
              <div key={lbl} className="text-center">
                <p className={`text-xl font-bold ${cls}`}>{val}</p>
                <p className="text-xs text-gray-400 mt-0.5">{lbl}</p>
              </div>
            ))}
          </div>
          {totals.cache_read > 0 && (
            <p className="text-xs text-gray-400 mt-3 text-center">
              Prompt caching saved ~<span className="text-emerald-500 font-medium">
                {fmtCost((totals.cache_read / 1_000_000) * (0.80 - 0.08))}
              </span> across {totals.runs} scored run{totals.runs !== 1 ? 's' : ''}.
            </p>
          )}
        </div>
      )}

      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Haiku 4.5 Rates</p>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5">
          {[
            ['Input',        '$0.80 / MTok', 'text-blue-400'],
            ['Cache write',  '$1.00 / MTok', 'text-purple-400'],
            ['Cache read',   '$0.08 / MTok', 'text-emerald-400'],
            ['Output',       '$4.00 / MTok', 'text-orange-400'],
          ].map(([lbl, rate, cls]) => (
            <div key={lbl} className="flex items-center justify-between text-sm">
              <span className="text-gray-500">{lbl}</span>
              <span className={`font-semibold tabular-nums ${cls}`}>{rate}</span>
            </div>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-pink-300 animate-pulse">Loading runs…</div>
      ) : runs.length === 0 ? (
        <div className="text-center py-12 text-gray-300">No runs recorded yet. Run a sweep first.</div>
      ) : totals.runs === 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-700">
          <p className="font-semibold mb-1">Token tracking starts from your next sweep.</p>
          <p className="text-amber-600">The {runs.length} run{runs.length !== 1 ? 's' : ''} shown are from before cost tracking was added. Run a new sweep and cost data will appear here automatically.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {runs.map(run => <RunRow key={run.id} run={run} />)}
          </div>
          {runs.length === limit && (
            <button
              onClick={() => setLimit(l => l + 10)}
              className="text-sm text-pink-400 hover:text-pink-500 text-center py-2"
            >
              Load more
            </button>
          )}
        </>
      )}
    </div>
  )
}

// ── constants ────────────────────────────────────────────────────────────────

const LOCKED_CITIES = ['New York', 'Remote']
const EXTRA_CITY_OPTIONS = ['San Francisco', 'Chicago', 'Washington DC', 'Los Angeles', 'Boston', 'Austin', 'Seattle', 'Miami']
const CAREER_LEVELS = [
  'Student/New Grad',
  'Early Career (1-3 years)',
  'Mid Level (3-7 years)',
  'Senior (7+ years)',
  'Executive',
]
const REMOTE_OPTIONS = ['On-site only', 'Hybrid ok', 'Remote ok', 'Remote preferred']

const SUGGESTED_CATEGORIES = [
  'Data Journalist', 'Data Analyst', 'Data Scientist', 'Associate Product Manager',
  'Product Analytics', 'ESG Analyst', 'Civic Tech', 'Creator Analytics',
  'Research Analyst', 'Business Analyst', 'UX Researcher', 'Growth Analyst',
  'Marketing Analyst', 'Quantitative Analyst', 'Policy Analyst',
]

const SUGGESTED_COMPANIES = [
  'New York Times', 'Washington Post', 'Reuters', 'Bloomberg', 'Axios',
  'Politico', 'ProPublica', 'The Markup', 'FiveThirtyEight', 'The Atlantic',
  'Vox Media', 'Spotify', 'Netflix', 'Apple', 'Google', 'Meta', 'Airbnb',
  'Stripe', 'LinkedIn', 'Pinterest', 'Figma', 'Duolingo',
]

const EDUCATION_LEVELS = ["High School", "Bachelor's", "Master's", "PhD"]
const WORK_ENVIRONMENTS = ["Startup", "Nonprofit", "Corporate", "Any"]
const CAREER_STAGES = ["Exploring", "Focused"]

// ── Tab 1: Profile ────────────────────────────────────────────────────────────

function ProfileTab({ prefs, setPrefs, save }) {
  const [resumeText, setResumeText] = useState(prefs.resume_text || '')
  const [careerGoals, setCareerGoals] = useState(prefs.career_goals || '')
  const [userName, setUserName] = useState(prefs.user_name || '')
  const [contactInfo, setContactInfo] = useState(prefs.contact_info || '')

  return (
    <div className="flex flex-col gap-5">
      {/* Name + Contact */}
      <SectionCard title="Identity" description="Used in generated cover letters and application headers.">
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Your Name</label>
            <input
              type="text"
              value={userName}
              onChange={e => setUserName(e.target.value)}
              onBlur={() => save({ user_name: userName })}
              placeholder="e.g. Hari Potharaju"
              className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-pink-200"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Contact Info</label>
            <input
              type="text"
              value={contactInfo}
              onChange={e => setContactInfo(e.target.value)}
              onBlur={() => save({ contact_info: contactInfo })}
              placeholder="e.g. email@domain.com | 555-1234 | linkedin.com/in/yourname"
              className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-pink-200"
            />
          </div>
        </div>
      </SectionCard>

      {/* Education + Career Level */}
      <SectionCard title="Education & Career Level" description="Controls what experience requirements the qualifier accepts.">
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Highest Education Level</label>
            <select
              value={prefs.education_level || "Bachelor's"}
              onChange={e => save({ education_level: e.target.value })}
              className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-pink-200"
            >
              {EDUCATION_LEVELS.map(lvl => (
                <option key={lvl} value={lvl}>{lvl}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Max Years of Experience</label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                max={10}
                value={prefs.max_experience_years ?? 1}
                onChange={e => setPrefs(p => ({ ...p, max_experience_years: Number(e.target.value) }))}
                onBlur={e => save({ max_experience_years: Number(e.target.value) })}
                className="w-24 border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-pink-200"
              />
              <span className="text-sm text-gray-500">years</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Career Level</label>
            <div className="flex flex-col gap-2">
              {CAREER_LEVELS.map(level => {
                const active = (prefs.career_level || 'Student/New Grad') === level
                return (
                  <button
                    key={level}
                    onClick={() => save({ career_level: level })}
                    className={`text-sm px-4 py-2.5 rounded-xl border font-medium text-left transition-colors ${
                      active
                        ? 'bg-pink-50 border-pink-200 text-pink-600'
                        : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-100 hover:text-gray-600'
                    }`}
                  >
                    {active ? '✓ ' : '  '}{level}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Resume */}
      <SectionCard title="Your Resume" description="Paste your resume here. Jessi uses it to score job fit and generate application materials.">
        <textarea
          value={resumeText}
          onChange={e => setResumeText(e.target.value)}
          onBlur={() => save({ resume_text: resumeText })}
          rows={10}
          placeholder="Paste your resume text here — education, experience, skills, projects…"
          className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                     focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-y font-mono"
        />
        <p className="text-xs text-gray-400 mt-2">Saves automatically when you click away.</p>
      </SectionCard>

      {/* Career Goals */}
      <SectionCard title="Career Goals" description="What you're aiming for. Jessi references this in chat and when tailoring materials.">
        <textarea
          value={careerGoals}
          onChange={e => setCareerGoals(e.target.value)}
          onBlur={() => save({ career_goals: careerGoals })}
          rows={4}
          placeholder="e.g. I want to work at a data journalism outlet or mission-driven nonprofit where I can combine data analysis with storytelling…"
          className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                     focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-y"
        />
        <p className="text-xs text-gray-400 mt-2">Saves automatically when you click away.</p>
      </SectionCard>
    </div>
  )
}

// ── Tab 2: Job Search ─────────────────────────────────────────────────────────

function JobSearchTab({ prefs, setPrefs, save }) {
  const [nlWant, setNlWant]         = useState(prefs.nl_want || '')
  const [nlDontWant, setNlDontWant] = useState(prefs.nl_dont_want || '')
  const [rescoring, setRescoring]   = useState(false)
  const [rescoreResult, setRescoreResult] = useState(null)
  const [clearing, setClearing]     = useState(false)
  const [lastRescoreAt, setLastRescoreAt] = useState(null)

  async function saveNl() { await save({ nl_want: nlWant, nl_dont_want: nlDontWant }) }

  async function handleRescore() {
    setRescoring(true); setRescoreResult(null)
    try {
      const r = await rescoreJobs()
      setRescoreResult(`Rescored ${r.rescored} jobs with your current preferences.`)
      setLastRescoreAt(new Date().toLocaleTimeString())
    } catch {
      setRescoreResult('Rescore failed — check backend.')
    } finally { setRescoring(false) }
  }

  async function handleClearFeed() {
    if (!window.confirm('Archive all current feed jobs and start fresh?')) return
    setClearing(true)
    try {
      const r = await clearFeed()
      setRescoreResult(`Cleared ${r.archived} jobs from feed.`)
    } catch {
      setRescoreResult('Clear failed — check backend.')
    } finally { setClearing(false) }
  }

  function addTo(field, value) {
    const list = prefs[field] || []
    if (!list.includes(value)) save({ [field]: [...list, value] })
  }
  function removeFrom(field, value) {
    save({ [field]: (prefs[field] || []).filter(v => v !== value) })
  }

  return (
    <div className="flex flex-col gap-5">
      {rescoreResult && (
        <div className="px-4 py-3 rounded-xl text-sm font-medium bg-pink-50 text-pink-600 border border-pink-100 flex items-center justify-between">
          <span>{rescoreResult}</span>
          <button onClick={() => setRescoreResult(null)} className="text-pink-300 hover:text-pink-500 ml-3 text-base leading-none">×</button>
        </div>
      )}

      <SectionCard title="Tell Jessi what you want" description="Describe in plain English what kinds of jobs excite you — and what you want to avoid.">
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">I want jobs that are…</label>
            <textarea
              value={nlWant}
              onChange={e => setNlWant(e.target.value)}
              onBlur={saveNl}
              rows={3}
              placeholder="e.g. mission-driven, at media companies, focused on data journalism or product analytics…"
              className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                         focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">I don't want…</label>
            <textarea
              value={nlDontWant}
              onChange={e => setNlDontWant(e.target.value)}
              onBlur={saveNl}
              rows={3}
              placeholder="e.g. big tech, consulting firms, healthcare industry, pure engineering roles…"
              className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                         focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-none"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <button
              onClick={handleRescore}
              disabled={rescoring || clearing}
              className="flex-1 bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
            >
              {rescoring ? 'Rescoring…' : '✦ Rescore Feed'}
            </button>
            <button
              onClick={handleClearFeed}
              disabled={rescoring || clearing}
              className="flex-1 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-600 text-sm font-medium px-4 py-2 rounded-xl transition-colors"
            >
              {clearing ? 'Clearing…' : '↺ Clear Feed'}
            </button>
          </div>
          {lastRescoreAt && <p className="text-xs text-gray-400">Last rescored at {lastRescoreAt}</p>}
        </div>
      </SectionCard>

      <SectionCard title="Job Categories" description="Jessi searches for these role types.">
        <TagList items={prefs.job_categories || []} onRemove={v => removeFrom('job_categories', v)} color="pink" />
        <AddInput placeholder="e.g. Data Journalist, ESG Analyst…" onAdd={v => addTo('job_categories', v)} />
        <div className="mt-3">
          <p className="text-xs text-gray-400 mb-2">Suggestions — click to add:</p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_CATEGORIES.filter(c => !(prefs.job_categories || []).includes(c)).map(c => (
              <button key={c} onClick={() => addTo('job_categories', c)}
                className="text-xs bg-gray-50 hover:bg-pink-50 hover:text-pink-500 border border-gray-200 hover:border-pink-200 text-gray-500 px-2.5 py-1 rounded-full transition-colors">
                + {c}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Target Companies" description="Jobs at these companies get a score boost.">
        <TagList items={prefs.target_companies || []} onRemove={v => removeFrom('target_companies', v)} color="green" />
        <AddInput placeholder="e.g. New York Times, Spotify…" onAdd={v => addTo('target_companies', v)} />
        <div className="mt-3">
          <p className="text-xs text-gray-400 mb-2">Suggestions:</p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_COMPANIES.filter(c => !(prefs.target_companies || []).includes(c)).map(c => (
              <button key={c} onClick={() => addTo('target_companies', c)}
                className="text-xs bg-gray-50 hover:bg-emerald-50 hover:text-emerald-600 border border-gray-200 hover:border-emerald-200 text-gray-500 px-2.5 py-1 rounded-full transition-colors">
                + {c}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Negative List" description="Jobs at these companies are always downranked.">
        <TagList items={prefs.negative_list || []} onRemove={v => removeFrom('negative_list', v)} color="red" />
        <AddInput placeholder="e.g. Cognizant, Infosys, staffing agency…" onAdd={v => addTo('negative_list', v)} buttonLabel="Block" />
      </SectionCard>

      <SectionCard title="Locations" description="NYC and Remote are always searched. Pick one additional city.">
        <div className="flex gap-2 mb-4">
          {LOCKED_CITIES.map(city => (
            <span key={city} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-xl border font-medium bg-pink-50 border-pink-200 text-pink-600 opacity-75 cursor-default select-none">
              ✓ {city}<span className="text-xs opacity-50">(always)</span>
            </span>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {EXTRA_CITY_OPTIONS.map(city => {
            const extraCity = (prefs.cities || []).find(c => !LOCKED_CITIES.includes(c))
            const active = extraCity === city
            return (
              <button key={city} onClick={() => save({ cities: [...LOCKED_CITIES, city] })}
                className={`text-left text-sm px-4 py-2.5 rounded-xl border transition-colors font-medium ${
                  active ? 'bg-pink-50 border-pink-200 text-pink-600' : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-100 hover:text-gray-600'
                }`}>
                {active ? '✓ ' : '  '}{city}
              </button>
            )
          })}
        </div>
      </SectionCard>

      <SectionCard title="Minimum Score Threshold" description="Jobs below this score are hidden from your feed by default.">
        <div className="flex items-center gap-4">
          <input
            type="range" min={0} max={90} step={5}
            value={prefs.score_threshold ?? 60}
            onChange={e => setPrefs(p => ({ ...p, score_threshold: Number(e.target.value) }))}
            onMouseUp={e => save({ score_threshold: Number(e.target.value) })}
            onTouchEnd={e => save({ score_threshold: Number(e.target.value) })}
            className="flex-1 accent-pink-500"
          />
          <span className="text-2xl font-bold text-pink-500 w-14 text-right">{prefs.score_threshold ?? 60}%</span>
        </div>
      </SectionCard>

      <SectionCard title="Work Environment" description="Helps Agent 2 calibrate fit scoring.">
        <div className="grid grid-cols-2 gap-2">
          {WORK_ENVIRONMENTS.map(opt => {
            const active = (prefs.work_environment || '').toLowerCase() === opt.toLowerCase()
            return (
              <button key={opt} onClick={() => save({ work_environment: opt.toLowerCase() })}
                className={`text-sm px-4 py-2.5 rounded-xl border font-medium text-left transition-colors ${
                  active ? 'bg-pink-50 border-pink-200 text-pink-600' : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-100 hover:text-gray-600'
                }`}>
                {active ? '✓ ' : '  '}{opt}
              </button>
            )
          })}
        </div>
      </SectionCard>

      <SectionCard title="Career Stage" description="Broad vs strict scoring mode.">
        <div className="grid grid-cols-2 gap-2">
          {CAREER_STAGES.map(opt => {
            const active = (prefs.career_stage || '').toLowerCase() === opt.toLowerCase()
            return (
              <button key={opt} onClick={() => save({ career_stage: opt.toLowerCase() })}
                className={`text-sm px-4 py-2.5 rounded-xl border font-medium text-left transition-colors ${
                  active ? 'bg-pink-50 border-pink-200 text-pink-600' : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-100 hover:text-gray-600'
                }`}>
                {active ? '✓ ' : '  '}{opt}
                <span className="block text-xs font-normal opacity-60 mt-0.5">
                  {opt === 'Exploring' ? 'Broad — niche opps count' : 'Strict — exact role fit only'}
                </span>
              </button>
            )
          })}
        </div>
      </SectionCard>

      <SectionCard title="Extra Keywords" description="Appended to every search query.">
        <TagList items={prefs.custom_keywords || []} onRemove={v => removeFrom('custom_keywords', v)} color="blue" />
        <AddInput placeholder="e.g. data visualization, SQL, Python…" onAdd={v => addTo('custom_keywords', v)} />
      </SectionCard>

      <SectionCard title="Remote Preference">
        <div className="grid grid-cols-2 gap-2">
          {REMOTE_OPTIONS.map(opt => {
            const active = prefs.remote_preference === opt
            return (
              <button key={opt} onClick={() => save({ remote_preference: opt })}
                className={`text-sm px-4 py-2.5 rounded-xl border transition-colors font-medium text-left ${
                  active ? 'bg-pink-50 border-pink-200 text-pink-600' : 'bg-gray-50 border-gray-200 text-gray-400 hover:border-pink-100 hover:text-gray-600'
                }`}>
                {active ? '✓ ' : '  '}{opt}
              </button>
            )
          })}
        </div>
      </SectionCard>

      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 text-sm text-gray-400">
        <p className="font-medium text-gray-500 mb-1">Tip: preferences don't auto-update old jobs.</p>
        <p>After changing settings, use <span className="text-pink-400 font-medium">✦ Rescore Feed</span> to re-evaluate all saved jobs, or <span className="text-pink-400 font-medium">↺ Clear Feed</span> to archive everything and run a fresh search.</p>
      </div>
    </div>
  )
}

// ── Tab 3: Filters ────────────────────────────────────────────────────────────

function FiltersTab({ prefs, save }) {
  function addTo(field, value) {
    const list = prefs[field] || []
    if (!list.includes(value)) save({ [field]: [...list, value] })
  }
  function removeFrom(field, value) {
    save({ [field]: (prefs[field] || []).filter(v => v !== value) })
  }

  return (
    <div className="flex flex-col gap-5">
      <SectionCard title="Reject if Title Contains" description="Agent 1 hard-rejects jobs whose titles contain these words.">
        <TagList items={prefs.disqualify_titles || []} onRemove={v => removeFrom('disqualify_titles', v)} color="red" />
        <AddInput placeholder="e.g. Senior, Director, VP…" onAdd={v => addTo('disqualify_titles', v)} buttonLabel="Block" />
      </SectionCard>

      <SectionCard title="Reject if Requirements Mention" description="Hard-rejects jobs if their description mentions these phrases.">
        <TagList items={prefs.disqualify_requirements || []} onRemove={v => removeFrom('disqualify_requirements', v)} color="red" />
        <AddInput placeholder="e.g. security clearance, active clearance…" onAdd={v => addTo('disqualify_requirements', v)} buttonLabel="Block" />
      </SectionCard>

      <SectionCard title="Job Types" description="Filter to only these employment types.">
        <TagList items={prefs.job_types || []} onRemove={v => removeFrom('job_types', v)} color="blue" />
        <AddInput placeholder="e.g. Full-time, Contract, Fellowship…" onAdd={v => addTo('job_types', v)} />
      </SectionCard>
    </div>
  )
}

// ── Tab 4: Application Assistant ──────────────────────────────────────────────

function ApplicationAssistantTab({ prefs, save }) {
  const [resumeTailoring, setResumeTailoring] = useState(
    prefs.resume_tailoring_instructions ||
    'Keep the style consistent with my resume. Do not rewrite every bullet, only optimize where necessary. Preserve all key metrics.'
  )
  const [coverLetter, setCoverLetter] = useState(
    prefs.cover_letter_instructions ||
    'Do not use em-dashes. Keep it genuine and concise. Do not use phrases like I am excited to apply. Reference specific details about the company.'
  )
  const [shortAnswer, setShortAnswer] = useState(
    prefs.short_answer_instructions ||
    'Be specific and draw from real experience. Stay under the word limit. Do not sound like AI.'
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-700">
        These instructions are passed directly to Jessi when generating your application materials. They override defaults and let you customize tone, style, and constraints.
      </div>

      <SectionCard title="Resume Tailoring Instructions" description="How Jessi should tailor your resume bullets for each job.">
        <textarea
          value={resumeTailoring}
          onChange={e => setResumeTailoring(e.target.value)}
          onBlur={() => save({ resume_tailoring_instructions: resumeTailoring })}
          rows={4}
          className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                     focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-y"
        />
        <p className="text-xs text-gray-400 mt-2">Saves automatically when you click away.</p>
      </SectionCard>

      <SectionCard title="Cover Letter Instructions" description="Tone, style, and phrasing guidance for your cover letters.">
        <textarea
          value={coverLetter}
          onChange={e => setCoverLetter(e.target.value)}
          onBlur={() => save({ cover_letter_instructions: coverLetter })}
          rows={4}
          className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                     focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-y"
        />
        <p className="text-xs text-gray-400 mt-2">Saves automatically when you click away.</p>
      </SectionCard>

      <SectionCard title="Short Answer Instructions" description="How to approach written questions or essays.">
        <textarea
          value={shortAnswer}
          onChange={e => setShortAnswer(e.target.value)}
          onBlur={() => save({ short_answer_instructions: shortAnswer })}
          rows={4}
          className="w-full border border-pink-100 rounded-xl px-3 py-2 text-sm text-gray-800 placeholder-gray-300
                     focus:outline-none focus:ring-2 focus:ring-pink-200 focus:border-pink-300 resize-y"
        />
        <p className="text-xs text-gray-400 mt-2">Saves automatically when you click away.</p>
      </SectionCard>
    </div>
  )
}

// ── main page ────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'profile',    label: 'Profile' },
  { id: 'job_search', label: 'Job Search' },
  { id: 'filters',    label: 'Filters' },
  { id: 'app_asst',   label: 'Application Assistant' },
  { id: 'tokens',     label: 'Token Usage' },
]

export default function Settings() {
  const [tab, setTab]       = useState('profile')
  const [prefs, setPrefs]   = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved]   = useState(false)
  const [error, setError]   = useState(null)

  useEffect(() => {
    getPreferences()
      .then(p => setPrefs(p))
      .catch(() => setError('Could not load preferences. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [])

  async function save(patch) {
    const updated = { ...prefs, ...patch }
    setPrefs(updated)
    setSaving(true)
    setSaved(false)
    try {
      await updatePreferences(patch)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Failed to save. Check backend.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center py-32">
      <div className="text-pink-300 text-lg animate-pulse">Loading preferences…</div>
    </div>
  )

  if (error) return (
    <div className="text-center py-20 text-red-400">{error}</div>
  )

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
          <p className="text-gray-400 text-sm mt-0.5">Jessi searches based on exactly what you set here.</p>
        </div>
        <div className={`text-sm font-medium px-3 py-1 rounded-full transition-all ${
          saved   ? 'bg-emerald-50 text-emerald-500' :
          saving  ? 'bg-pink-50 text-pink-400 animate-pulse' :
                    'bg-transparent text-transparent'
        }`}>
          {saved ? '✓ Saved' : saving ? 'Saving…' : '·'}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-2xl p-1 mb-6 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-shrink-0 text-sm font-semibold py-2 px-3 rounded-xl transition-colors ${
              tab === t.id
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile'    && <ProfileTab prefs={prefs} setPrefs={setPrefs} save={save} />}
      {tab === 'job_search' && <JobSearchTab prefs={prefs} setPrefs={setPrefs} save={save} />}
      {tab === 'filters'    && <FiltersTab prefs={prefs} save={save} />}
      {tab === 'app_asst'   && <ApplicationAssistantTab prefs={prefs} save={save} />}
      {tab === 'tokens'     && <TokenUsageTab />}
    </div>
  )
}
