import { useState, useEffect, useCallback } from 'react'
import {
  getApplicationJobs,
  startApplication,
  getApplicationItems,
  generateApplicationItem,
  approveApplicationItem,
  updateTrackerStatus,
} from '../lib/api'

// ── helpers ──────────────────────────────────────────────────────────────────

function fmtDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function ScoreBadge({ score }) {
  if (score == null) return null
  const color =
    score >= 80 ? 'bg-emerald-50 text-emerald-600 border-emerald-200' :
    score >= 60 ? 'bg-pink-50 text-pink-600 border-pink-200' :
                  'bg-gray-100 text-gray-400 border-gray-200'
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${color}`}>
      {score}%
    </span>
  )
}

const TRACKER_STATUS_META = {
  not_started: { label: 'Not Started', color: 'bg-gray-100 text-gray-500 border-gray-200' },
  in_progress:  { label: 'In Progress', color: 'bg-blue-50 text-blue-600 border-blue-200' },
  waiting:      { label: 'Waiting',     color: 'bg-yellow-50 text-yellow-600 border-yellow-200' },
  interview:    { label: 'Interview',   color: 'bg-green-50 text-green-600 border-green-200' },
  rejected:     { label: 'Rejected',    color: 'bg-red-50 text-red-500 border-red-200' },
  completed:    { label: 'Completed',   color: 'bg-teal-50 text-teal-600 border-teal-200' },
}

const STATUS_CYCLE = ['not_started', 'in_progress', 'waiting', 'interview', 'rejected', 'completed']

function nextStatus(current) {
  const idx = STATUS_CYCLE.indexOf(current || 'not_started')
  return STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]
}

// ── application panel ────────────────────────────────────────────────────────

function ItemRow({ job, item, onItemUpdate }) {
  const [generating, setGenerating] = useState(false)
  const [content, setContent] = useState(item.content || '')
  const [approved, setApproved] = useState(item.approved || false)
  const [regenNote, setRegenNote] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setContent(item.content || '')
    setApproved(item.approved || false)
  }, [item])

  async function handleGenerate(useHaiku = false) {
    setGenerating(true)
    setRegenNote(useHaiku ? 'Regenerating with Claude Haiku…' : '')
    try {
      const result = await generateApplicationItem(job.id, item.id, useHaiku)
      setContent(result.content || '')
      onItemUpdate(item.id, { content: result.content, approved: false })
      setApproved(false)
    } catch (e) {
      console.error('Generate failed', e)
    } finally {
      setGenerating(false)
      setRegenNote('')
    }
  }

  async function handleApprove() {
    try {
      await approveApplicationItem(job.id, item.id)
      setApproved(true)
      onItemUpdate(item.id, { approved: true, content })
    } catch (e) {
      console.error('Approve failed', e)
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className={`border rounded-xl p-4 flex flex-col gap-3 ${approved ? 'border-emerald-200 bg-emerald-50/30' : 'border-pink-100 bg-white'}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {approved && <span className="text-emerald-500 text-base">✓</span>}
          <span className="text-sm font-semibold text-gray-800">{item.label}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${
            item.required
              ? 'bg-pink-50 text-pink-500 border-pink-200'
              : 'bg-gray-100 text-gray-400 border-gray-200'
          }`}>
            {item.required ? 'required' : 'optional'}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!approved && (
            <button
              onClick={() => handleGenerate(false)}
              disabled={generating}
              className="text-xs bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-white font-semibold px-3 py-1.5 rounded-lg transition-colors"
            >
              {generating && !regenNote ? 'Generating…' : content ? 'Regenerate' : 'Generate'}
            </button>
          )}
          {content && !approved && (
            <button
              onClick={handleApprove}
              className="text-xs bg-emerald-500 hover:bg-emerald-400 text-white font-semibold px-3 py-1.5 rounded-lg transition-colors"
            >
              Approve ✓
            </button>
          )}
          {content && (
            <button
              onClick={handleCopy}
              className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 font-medium px-3 py-1.5 rounded-lg transition-colors"
            >
              {copied ? 'Copied!' : 'Copy'}
            </button>
          )}
        </div>
      </div>

      {regenNote && (
        <p className="text-xs text-blue-400 animate-pulse">{regenNote}</p>
      )}

      {content && (
        <textarea
          value={content}
          onChange={e => !approved && setContent(e.target.value)}
          readOnly={approved}
          rows={8}
          className={`w-full border rounded-xl px-3 py-2 text-sm font-mono resize-y focus:outline-none focus:ring-2 focus:ring-pink-200
            ${approved
              ? 'border-emerald-200 bg-emerald-50/20 text-gray-700 cursor-default'
              : 'border-pink-100 text-gray-800 focus:border-pink-300'
            }`}
        />
      )}

      {!approved && content && (
        <button
          onClick={() => handleGenerate(true)}
          disabled={generating}
          className="text-xs text-gray-400 hover:text-blue-500 self-start transition-colors disabled:opacity-50"
        >
          (use smarter frog 🐸)
        </button>
      )}
    </div>
  )
}

function ApplicationPanel({ job, onClose, onJobUpdated }) {
  const [items, setItems] = useState(job.application_items || [])
  const [starting, setStarting] = useState(false)
  const [started, setStarted] = useState(job.application_started || false)

  const allRequiredApproved =
    items.length > 0 &&
    items.filter(i => i.required).every(i => i.approved)

  async function handleStart() {
    setStarting(true)
    try {
      const result = await startApplication(job.id)
      setItems(result.items || [])
      setStarted(true)
      onJobUpdated(job.id, { application_started: true, application_items: result.items || [] })
    } catch (e) {
      console.error('Start application failed', e)
    } finally {
      setStarting(false)
    }
  }

  function handleItemUpdate(itemId, patch) {
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, ...patch } : i))
  }

  return (
    <div className="bg-white border border-pink-100 rounded-2xl shadow-card overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-start justify-between px-6 py-4 border-b border-pink-50">
        <div>
          <h3 className="font-bold text-gray-900 text-base">{job.title}</h3>
          <p className="text-sm text-gray-500">{job.company}</p>
        </div>
        <div className="flex items-center gap-2">
          <ScoreBadge score={job.ai_score} />
          <button onClick={onClose} className="text-gray-300 hover:text-gray-500 text-xl leading-none ml-1">×</button>
        </div>
      </div>

      <div className="px-6 py-5 flex flex-col gap-5 overflow-y-auto max-h-[70vh]">
        {/* Not started yet */}
        {!started && !starting && (
          <>
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Description Preview</p>
              <p className="text-sm text-gray-600 line-clamp-4">{job.description || 'No description available.'}</p>
            </div>
            <button
              onClick={handleStart}
              className="bg-emerald-500 hover:bg-emerald-400 text-white font-semibold text-sm px-5 py-3 rounded-xl transition-colors"
            >
              Start Application
            </button>
          </>
        )}

        {/* Analyzing */}
        {starting && (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <div className="text-3xl animate-bounce">🐸</div>
            <p className="text-sm text-pink-400 animate-pulse font-medium">Jessi is reading the job description…</p>
            <p className="text-xs text-gray-300">Building your application checklist</p>
          </div>
        )}

        {/* Checklist */}
        {started && !starting && (
          <>
            <div className="flex flex-col gap-3">
              {items.map(item => (
                <ItemRow
                  key={item.id}
                  job={job}
                  item={item}
                  onItemUpdate={handleItemUpdate}
                />
              ))}
            </div>

            {/* Progress */}
            <div className="text-xs text-gray-400">
              {items.filter(i => i.approved).length} / {items.length} items approved
              {items.filter(i => i.required).length > 0 && (
                <span className="ml-2">({items.filter(i => i.required && i.approved).length}/{items.filter(i => i.required).length} required)</span>
              )}
            </div>

            {/* All required approved */}
            {allRequiredApproved && (
              <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-4 flex flex-col gap-3">
                <a
                  href={job.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-center bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-sm px-5 py-3 rounded-xl transition-colors"
                >
                  Open Application →
                </a>
                <p className="text-xs text-emerald-600 text-center">All required materials are ready.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ── saved subtab ─────────────────────────────────────────────────────────────

function SavedTab({ jobs, onJobUpdated }) {
  const [selectedJob, setSelectedJob] = useState(null)

  const savedJobs = jobs.filter(j => !j.application_started)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Job list */}
      <div className="flex flex-col gap-3">
        {savedJobs.length === 0 && (
          <div className="text-center py-16 text-gray-300">
            <p className="text-4xl mb-3">📋</p>
            <p className="text-sm">No saved jobs yet. Approve jobs in your feed to start here.</p>
          </div>
        )}
        {savedJobs.map(job => (
          <button
            key={job.id}
            onClick={() => setSelectedJob(selectedJob?.id === job.id ? null : job)}
            className={`w-full text-left bg-white border rounded-2xl px-5 py-4 shadow-sm transition-all hover:shadow-md ${
              selectedJob?.id === job.id
                ? 'border-pink-300 ring-1 ring-pink-200'
                : 'border-pink-100 hover:border-pink-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900 text-sm">{job.company}</p>
                <p className="text-sm text-gray-500 mt-0.5">{job.title}</p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <ScoreBadge score={job.ai_score} />
                {job.fetched_at && (
                  <span className="text-xs text-gray-300">{fmtDate(job.fetched_at)}</span>
                )}
              </div>
            </div>
            {job.ai_tags && job.ai_tags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {job.ai_tags.slice(0, 3).map(tag => (
                  <span key={tag} className="text-xs bg-pink-50 text-pink-400 border border-pink-100 px-2 py-0.5 rounded-full">
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </button>
        ))}
      </div>

      {/* Panel */}
      {selectedJob && (
        <ApplicationPanel
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onJobUpdated={(id, patch) => {
            onJobUpdated(id, patch)
            setSelectedJob(prev => prev && prev.id === id ? { ...prev, ...patch } : prev)
          }}
        />
      )}
    </div>
  )
}

// ── in progress subtab ────────────────────────────────────────────────────────

function InProgressTab({ jobs, onJobUpdated }) {
  const [selectedJob, setSelectedJob] = useState(null)

  const inProgressJobs = jobs.filter(j => j.application_started)

  function getProgress(job) {
    const items = job.application_items || []
    const approved = items.filter(i => i.approved).length
    return `${approved} / ${items.length} items approved`
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Job list */}
      <div className="flex flex-col gap-3">
        {inProgressJobs.length === 0 && (
          <div className="text-center py-16 text-gray-300">
            <p className="text-4xl mb-3">🚀</p>
            <p className="text-sm">No applications in progress yet. Start one from the Saved tab.</p>
          </div>
        )}
        {inProgressJobs.map(job => (
          <button
            key={job.id}
            onClick={() => setSelectedJob(selectedJob?.id === job.id ? null : job)}
            className={`w-full text-left bg-white border rounded-2xl px-5 py-4 shadow-sm transition-all hover:shadow-md ${
              selectedJob?.id === job.id
                ? 'border-pink-300 ring-1 ring-pink-200'
                : 'border-pink-100 hover:border-pink-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900 text-sm">{job.company}</p>
                <p className="text-sm text-gray-500 mt-0.5">{job.title}</p>
              </div>
              <ScoreBadge score={job.ai_score} />
            </div>
            <p className="text-xs text-blue-500 font-medium mt-2">{getProgress(job)}</p>
          </button>
        ))}
      </div>

      {/* Panel */}
      {selectedJob && (
        <ApplicationPanel
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onJobUpdated={(id, patch) => {
            onJobUpdated(id, patch)
            setSelectedJob(prev => prev && prev.id === id ? { ...prev, ...patch } : prev)
          }}
        />
      )}
    </div>
  )
}

// ── tracker subtab ────────────────────────────────────────────────────────────

function TrackerTab({ jobs, onJobUpdated }) {
  const [sortKey, setSortKey] = useState('fetched_at')
  const [sortAsc, setSortAsc] = useState(false)
  const [editingNotes, setEditingNotes] = useState(null)
  const [noteVal, setNoteVal] = useState('')
  const [statusDropdown, setStatusDropdown] = useState(null)

  function handleSort(key) {
    if (sortKey === key) {
      setSortAsc(a => !a)
    } else {
      setSortKey(key)
      setSortAsc(true)
    }
  }

  const sorted = [...jobs].sort((a, b) => {
    let aVal = a[sortKey] || ''
    let bVal = b[sortKey] || ''
    if (sortKey === 'ai_score') {
      aVal = Number(aVal) || 0
      bVal = Number(bVal) || 0
    }
    if (aVal < bVal) return sortAsc ? -1 : 1
    if (aVal > bVal) return sortAsc ? 1 : -1
    return 0
  })

  async function handleStatusChange(job, newStatus) {
    try {
      await updateTrackerStatus(job.id, newStatus, undefined)
      onJobUpdated(job.id, { tracker_status: newStatus })
    } catch (e) {
      console.error('Status update failed', e)
    }
    setStatusDropdown(null)
  }

  async function handleNotesSave(job) {
    try {
      await updateTrackerStatus(job.id, undefined, noteVal)
      onJobUpdated(job.id, { tracker_notes: noteVal })
    } catch (e) {
      console.error('Notes update failed', e)
    }
    setEditingNotes(null)
  }

  function SortHeader({ col, label }) {
    const active = sortKey === col
    return (
      <button
        onClick={() => handleSort(col)}
        className={`text-left text-xs font-semibold uppercase tracking-wide transition-colors ${
          active ? 'text-pink-500' : 'text-gray-400 hover:text-gray-600'
        }`}
      >
        {label} {active ? (sortAsc ? '↑' : '↓') : ''}
      </button>
    )
  }

  return (
    <div className="bg-white border border-pink-100 rounded-2xl overflow-hidden">
      {jobs.length === 0 ? (
        <div className="text-center py-16 text-gray-300">
          <p className="text-4xl mb-3">📌</p>
          <p className="text-sm">No approved jobs yet. Approve jobs in your feed to see them here.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-pink-50/60 border-b border-pink-100">
              <tr>
                <th className="px-4 py-3 text-left"><SortHeader col="company" label="Company" /></th>
                <th className="px-4 py-3 text-left"><SortHeader col="title" label="Role" /></th>
                <th className="px-4 py-3 text-left"><SortHeader col="fetched_at" label="Date" /></th>
                <th className="px-4 py-3 text-left"><SortHeader col="tracker_status" label="Status" /></th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pink-50">
              {sorted.map(job => {
                const status = job.tracker_status || 'not_started'
                const meta = TRACKER_STATUS_META[status] || TRACKER_STATUS_META.not_started
                const isEditingNote = editingNotes === job.id
                const isStatusOpen = statusDropdown === job.id

                return (
                  <tr key={job.id} className="hover:bg-pink-25 transition-colors">
                    <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{job.company}</td>
                    <td className="px-4 py-3 text-gray-600 max-w-[200px] truncate">{job.title}</td>
                    <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">{fmtDate(job.fetched_at)}</td>
                    <td className="px-4 py-3">
                      <div className="relative">
                        <button
                          onClick={() => setStatusDropdown(isStatusOpen ? null : job.id)}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors ${meta.color}`}
                        >
                          {meta.label}
                        </button>
                        {isStatusOpen && (
                          <div className="absolute left-0 top-8 z-20 bg-white border border-pink-100 rounded-xl shadow-lg overflow-hidden min-w-[140px]">
                            {STATUS_CYCLE.map(s => {
                              const m = TRACKER_STATUS_META[s]
                              return (
                                <button
                                  key={s}
                                  onClick={() => handleStatusChange(job, s)}
                                  className={`w-full text-left text-xs px-3 py-2 font-medium transition-colors hover:bg-pink-50 ${
                                    s === status ? 'text-pink-500 font-semibold' : 'text-gray-600'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      {isEditingNote ? (
                        <div className="flex gap-1">
                          <input
                            autoFocus
                            value={noteVal}
                            onChange={e => setNoteVal(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') handleNotesSave(job)
                              if (e.key === 'Escape') setEditingNotes(null)
                            }}
                            className="flex-1 border border-pink-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-pink-300"
                          />
                          <button
                            onClick={() => handleNotesSave(job)}
                            className="text-xs text-emerald-500 hover:text-emerald-600 font-semibold px-1"
                          >
                            ✓
                          </button>
                          <button
                            onClick={() => setEditingNotes(null)}
                            className="text-xs text-gray-300 hover:text-gray-500 px-1"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingNotes(job.id)
                            setNoteVal(job.tracker_notes || '')
                          }}
                          className="text-xs text-gray-500 hover:text-pink-500 text-left truncate max-w-full transition-colors"
                        >
                          {job.tracker_notes || <span className="text-gray-300 italic">Add note…</span>}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── main page ────────────────────────────────────────────────────────────────

const SUBTABS = [
  { id: 'saved',       label: 'Saved' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'tracker',     label: 'Tracker' },
]

export default function Applications() {
  const [tab, setTab]       = useState('saved')
  const [jobs, setJobs]     = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState(null)

  useEffect(() => {
    setLoading(true)
    getApplicationJobs()
      .then(r => setJobs(r.jobs || []))
      .catch(() => setError('Could not load jobs. Is the backend running?'))
      .finally(() => setLoading(false))
  }, [])

  const handleJobUpdated = useCallback((id, patch) => {
    setJobs(prev => prev.map(j => j.id === id ? { ...j, ...patch } : j))
  }, [])

  if (loading) return (
    <div className="flex items-center justify-center py-32">
      <div className="text-pink-300 text-lg animate-pulse">Loading applications…</div>
    </div>
  )

  if (error) return (
    <div className="text-center py-20 text-red-400">{error}</div>
  )

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Applications</h1>
          <p className="text-gray-400 text-sm mt-0.5">AI-drafted materials, checklist, and status tracker.</p>
        </div>
        <div className="text-sm text-gray-400">
          {jobs.length} approved job{jobs.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Subtab selector */}
      <div className="flex gap-1 bg-gray-100 rounded-2xl p-1 mb-6 max-w-sm">
        {SUBTABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 text-sm font-semibold py-2 rounded-xl transition-colors ${
              tab === t.id
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'saved' && (
        <SavedTab jobs={jobs} onJobUpdated={handleJobUpdated} />
      )}
      {tab === 'in_progress' && (
        <InProgressTab jobs={jobs} onJobUpdated={handleJobUpdated} />
      )}
      {tab === 'tracker' && (
        <TrackerTab jobs={jobs} onJobUpdated={handleJobUpdated} />
      )}
    </div>
  )
}
