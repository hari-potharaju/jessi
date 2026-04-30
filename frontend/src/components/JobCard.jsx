import { useState } from 'react'
import { updateJobStatus } from '../lib/api'

const SKIP_REASONS = [
  'Wrong seniority level',
  'Bad location',
  'Company on negative list',
  'Not the right role type',
  'Salary too low',
  'Other',
]

const SOURCE_PILL = {
  linkedin:  'bg-blue-50 text-blue-500',
  adzuna:    'bg-orange-50 text-orange-500',
  remotive:  'bg-rose-50 text-rose-500',
  hn_jobs:   'bg-amber-50 text-amber-600',
  hn_hiring: 'bg-yellow-50 text-yellow-600',
}

const LABEL_PILL = {
  new:      'bg-emerald-50 text-emerald-600 border-emerald-200',
  rescored: 'bg-blue-50 text-blue-500 border-blue-200',
}

function ScoreBadge({ score }) {
  const style =
    score >= 80 ? 'bg-emerald-50 text-emerald-600 border-emerald-200' :
    score >= 60 ? 'bg-pink-50   text-pink-500   border-pink-200'      :
                  'bg-gray-50   text-gray-400   border-gray-200'
  return (
    <span className={`text-sm font-bold px-2.5 py-0.5 rounded-full border ${style}`}>
      {score}%
    </span>
  )
}

function timeAgo(iso) {
  if (!iso) return ''
  const h = Math.floor((Date.now() - new Date(iso)) / 3600000)
  if (h > 48) return `${Math.floor(h / 24)}d ago`
  if (h >= 1)  return `${h}h ago`
  const m = Math.floor((Date.now() - new Date(iso)) / 60000)
  return m >= 1 ? `${m}m ago` : 'just now'
}

export default function JobCard({ job, label, onAction }) {
  const [skipOpen, setSkipOpen] = useState(false)
  const [busy, setBusy]         = useState(false)

  async function approve() {
    setBusy(true)
    await updateJobStatus(job.id, 'approved')
    onAction(job.id)
  }

  async function skip(reason) {
    setBusy(true)
    await updateJobStatus(job.id, 'skipped', reason)
    onAction(job.id)
    setSkipOpen(false)
  }

  const tags = Array.isArray(job.ai_tags) ? job.ai_tags : []
  const posted = timeAgo(job.posted_at || job.fetched_at)

  return (
    <div className="bg-white border border-pink-100 rounded-2xl p-5 flex flex-col gap-3 shadow-card hover:shadow-md hover:border-pink-200 transition-all">
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-gray-900 hover:text-pink-500 transition-colors leading-snug line-clamp-2"
          >
            {job.title}
          </a>
          <p className="text-sm text-gray-500 mt-0.5">
            {job.company}{job.location ? ` · ${job.location}` : ''}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <ScoreBadge score={job.ai_score ?? 0} />
          <div className="flex items-center gap-1">
            {label && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${LABEL_PILL[label]}`}>
                {label === 'new' ? 'New' : 'Rescored'}
              </span>
            )}
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${SOURCE_PILL[job.source] || 'bg-gray-50 text-gray-400'}`}>
              {job.source}
            </span>
          </div>
        </div>
      </div>

      {/* AI reason */}
      {job.ai_reason && (
        <p className="text-sm text-gray-500 leading-relaxed border-l-2 border-pink-200 pl-3">
          {job.ai_reason}
        </p>
      )}

      {/* Tags + time */}
      <div className="flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <span key={tag} className="text-xs bg-pink-50 text-pink-500 border border-pink-100 px-2 py-0.5 rounded-full">
            {tag}
          </span>
        ))}
        <div className="ml-auto flex items-center gap-2 text-xs text-gray-400">
          {job.salary && <span>{job.salary}</span>}
          {posted && <span>{posted}</span>}
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-1 relative">
        <button
          onClick={approve}
          disabled={busy}
          className="flex-1 bg-pink-500 hover:bg-pink-400 active:bg-pink-600 disabled:opacity-50 text-white text-sm font-semibold py-2 rounded-xl transition-colors"
        >
          ✓ Approve
        </button>
        <button
          onClick={() => setSkipOpen(v => !v)}
          disabled={busy}
          className="flex-1 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-600 text-sm font-medium py-2 rounded-xl transition-colors"
        >
          Skip ↓
        </button>

        {skipOpen && (
          <div className="absolute bottom-full left-0 mb-2 w-full bg-white border border-pink-100 rounded-2xl p-2 shadow-lg z-10">
            <p className="text-xs text-gray-400 px-2 py-1 uppercase tracking-wide">Why skip?</p>
            {SKIP_REASONS.map((r) => (
              <button
                key={r}
                onClick={() => skip(r)}
                className="w-full text-left text-sm text-gray-600 hover:bg-pink-50 hover:text-pink-500 px-3 py-1.5 rounded-xl transition-colors"
              >
                {r}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
