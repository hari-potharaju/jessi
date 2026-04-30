import axios from 'axios'

const BASE = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({ baseURL: BASE })

export const getJobs = (params = {}) =>
  api.get('/jobs/feed', { params }).then((r) => r.data)

export const updateJobStatus = (id, status, skipReason = null) =>
  api.patch(`/jobs/${id}`, { status, skip_reason: skipReason }).then((r) => r.data)

export const getPreferences = () =>
  api.get('/preferences').then((r) => r.data)

export const updatePreferences = (data) =>
  api.put('/preferences', data).then((r) => r.data)

export const triggerSweep = (sweepName = 'manual') =>
  api.post(`/sweep/trigger?sweep_name=${sweepName}`).then((r) => r.data)

export const getSweepStatus = () =>
  api.get('/sweep/status').then((r) => r.data)

export const rescoreJobs = () =>
  api.post('/jobs/rescore').then((r) => r.data)

export const clearFeed = () =>
  api.post('/feed/clear').then((r) => r.data)

export const getSearchRuns = (limit = 10) =>
  api.get('/feed/search-runs', { params: { limit } }).then((r) => r.data)

export const sendChatMessage = (message) =>
  api.post('/chat/message', { message }).then((r) => r.data)

export const getChatHistory = (limit = 60) =>
  api.get('/chat/history', { params: { limit } }).then((r) => r.data)

export const clearChatHistory = () =>
  api.delete('/chat/history').then((r) => r.data)

export const updateCareerGoals = (goals) =>
  api.patch('/chat/goals', { goals }).then((r) => r.data)

export const getApplicationJobs = () =>
  api.get('/applications/list').then(r => r.data)

export const startApplication = (jobId) =>
  api.post(`/applications/${jobId}/start`).then(r => r.data)

export const getApplicationItems = (jobId) =>
  api.get(`/applications/${jobId}/items`).then(r => r.data)

export const generateApplicationItem = (jobId, itemId, useHaiku = false) =>
  api.post(`/applications/${jobId}/generate`, { item_id: itemId, use_haiku: useHaiku }).then(r => r.data)

export const approveApplicationItem = (jobId, itemId) =>
  api.patch(`/applications/${jobId}/items/${itemId}/approve`).then(r => r.data)

export const updateTrackerStatus = (jobId, trackerStatus, trackerNotes) =>
  api.patch(`/applications/${jobId}/tracker`, { tracker_status: trackerStatus, tracker_notes: trackerNotes }).then(r => r.data)
