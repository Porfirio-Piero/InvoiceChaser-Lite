import React from 'react'
import { createTask, fetchHeartbeatState, fetchOrg, fetchRegistry, fetchTasks, runHeartbeat, updateTask } from '../api'
import type { TaskMasterTask } from '../types'

type Snapshot = {
  agents: number
  inProgress: number
  pendingApprovals: number
  blocked: number
}

type LaneKey = 'Backlog' | 'In Progress' | 'Blocked' | 'Completed'
const LANES: LaneKey[] = ['Backlog', 'In Progress', 'Blocked', 'Completed']

function normalizeLane(task: TaskMasterTask): LaneKey {
  const s = String(task.status || task.column || 'Backlog').toLowerCase()
  if (s.includes('progress')) return 'In Progress'
  if (s.includes('block')) return 'Blocked'
  if (s.includes('done') || s.includes('complete')) return 'Completed'
  return 'Backlog'
}

function toDelta(current: number, previous: number | null) {
  if (previous === null) return '24h: --'
  const diff = current - previous
  if (diff === 0) return '24h: 0'
  return `24h: ${diff > 0 ? '+' : ''}${diff}`
}

function heartbeatStatusLabel(heartbeat: any): 'Healthy' | 'Issues' | 'No Data' {
  const detections = Array.isArray(heartbeat?.detections) ? heartbeat.detections : []
  if (!detections.length || detections.includes('NO_DATA_YET')) return 'No Data'
  if (detections.includes('HEALTHY')) return 'Healthy'
  return 'Issues'
}

export function MissionView() {
  const [loading, setLoading] = React.useState(true)
  const [err, setErr] = React.useState<string | null>(null)
  const [snapshot, setSnapshot] = React.useState<any>(null)
  const [tasks, setTasks] = React.useState<TaskMasterTask[]>([])
  const [draggingId, setDraggingId] = React.useState<string | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [agentOptions, setAgentOptions] = React.useState<string[]>([])
  const [showQuickAdd, setShowQuickAdd] = React.useState(false)
  const [newTitle, setNewTitle] = React.useState('')
  const [newOwner, setNewOwner] = React.useState('')
  const [newPriority, setNewPriority] = React.useState('medium')
  const [newNotes, setNewNotes] = React.useState('')
  const [expandedCardId, setExpandedCardId] = React.useState<string | null>(null)
  const [inlineSavingId, setInlineSavingId] = React.useState<string | null>(null)
  const [popoutTaskId, setPopoutTaskId] = React.useState<string | null>(null)
  const prevRef = React.useRef<Snapshot | null>(null)

  const refresh = React.useCallback(async () => {
    setLoading(true)
    try {
      const [registry, org, tasksRes, heartbeat] = await Promise.all([
        fetchRegistry(),
        fetchOrg(),
        fetchTasks(),
        fetchHeartbeatState(),
      ])

      const taskList = tasksRes.tasks || []
      setTasks(taskList)
      setAgentOptions((org?.agents || []).map((a: any) => String(a.id)).filter(Boolean))
      if (!selectedId && taskList[0]?.id) setSelectedId(taskList[0].id)
      const blocked = taskList.filter((t) => (t.status || '').toLowerCase().includes('blocked')).length
      const inProgress = taskList.filter((t) => (t.status || '').toLowerCase().includes('progress')).length
      const pendingApprovals = taskList.filter((t) => {
        const s = (t.status || '').toLowerCase()
        return s.includes('approval') || s.includes('pending approval')
      }).length
      const agents = org?.agents?.length || 0

      const current: Snapshot = { agents, inProgress, pendingApprovals, blocked }
      const previous = prevRef.current
      prevRef.current = current

      setSnapshot({
        registry,
        org,
        heartbeat: heartbeat.state,
        current,
        previous,
      })
      setErr(null)
    } catch (e) {
      setErr(String(e))
    } finally {
      setLoading(false)
    }
  }, [selectedId])

  React.useEffect(() => {
    refresh()
  }, [refresh])

  React.useEffect(() => {
    function syncPopoutFromHash() {
      const hash = window.location.hash || ''
      const qIndex = hash.indexOf('?')
      if (qIndex < 0) {
        setPopoutTaskId(null)
        return
      }
      const queryString = hash.slice(qIndex + 1)
      const params = new URLSearchParams(queryString)
      const taskId = params.get('editTask')
      setPopoutTaskId(taskId || null)
      if (taskId) {
        setSelectedId(taskId)
        setExpandedCardId(taskId)
      }
    }
    syncPopoutFromHash()
    window.addEventListener('hashchange', syncPopoutFromHash)
    return () => window.removeEventListener('hashchange', syncPopoutFromHash)
  }, [])

  const heartbeat = snapshot?.heartbeat || {}
  const heartbeatStatus = heartbeatStatusLabel(heartbeat)
  const statusClass =
    heartbeatStatus === 'Healthy'
      ? 'mc-badge-good'
      : heartbeatStatus === 'Issues'
        ? 'mc-badge-bad'
        : 'mc-badge-warn'

  const cardData = [
    { key: 'agents', label: 'Agents', icon: 'AG', value: snapshot?.current?.agents ?? (loading ? '...' : 0) },
    { key: 'inProgress', label: 'In Progress', icon: 'IP', value: snapshot?.current?.inProgress ?? (loading ? '...' : 0) },
    { key: 'pendingApprovals', label: 'Pending Approvals', icon: 'AP', value: snapshot?.current?.pendingApprovals ?? (loading ? '...' : 0) },
    { key: 'blocked', label: 'Blocked', icon: 'BL', value: snapshot?.current?.blocked ?? (loading ? '...' : 0) },
  ] as const

  const grouped = React.useMemo(() => {
    const map: Record<LaneKey, TaskMasterTask[]> = {
      Backlog: [],
      'In Progress': [],
      Blocked: [],
      Completed: [],
    }
    for (const task of tasks) map[normalizeLane(task)].push(task)
    return map
  }, [tasks])

  const displayGrouped = React.useMemo(() => {
    if (!popoutTaskId) return grouped
    const filtered: Record<LaneKey, TaskMasterTask[]> = {
      Backlog: [],
      'In Progress': [],
      Blocked: [],
      Completed: [],
    }
    for (const lane of LANES) {
      filtered[lane] = grouped[lane].filter((t) => t.id === popoutTaskId)
    }
    return filtered
  }, [grouped, popoutTaskId])

  const selectedTask = selectedId ? tasks.find((t) => t.id === selectedId) || null : null
  const [draft, setDraft] = React.useState<{
    id: string
    title: string
    ownerAgent: string
    priority: string
    description: string
    dueDate: string
    approvalState: string
    blockerText: string
    flowStage: string
    tagsInput: string
    notes: string
    status: LaneKey
  } | null>(null)

  React.useEffect(() => {
    if (!selectedTask) {
      setDraft(null)
      return
    }
    setDraft({
      id: selectedTask.id,
      title: String(selectedTask.title || ''),
      ownerAgent: String(selectedTask.ownerAgent || ''),
      priority: String(selectedTask.priority || 'medium'),
      description: String(selectedTask.description || ''),
      dueDate: String(selectedTask.dueDate || ''),
      approvalState: String(selectedTask.approvalState || 'pending'),
      blockerText: String(selectedTask.blockerText || ''),
      flowStage: String(selectedTask.flowStage || 'intake'),
      tagsInput: Array.isArray(selectedTask.tags) ? selectedTask.tags.join(', ') : '',
      notes: String(selectedTask.notes || ''),
      status: normalizeLane(selectedTask),
    })
  }, [selectedTask?.id, selectedTask?.title, selectedTask?.ownerAgent, selectedTask?.priority, selectedTask?.description, selectedTask?.dueDate, selectedTask?.approvalState, selectedTask?.blockerText, selectedTask?.flowStage, selectedTask?.notes, selectedTask?.status, selectedTask?.column, selectedTask?.tags])

  async function addMissionTask() {
    if (!newTitle.trim()) return
    const res = await createTask({
      title: newTitle.trim(),
      status: 'Backlog',
      priority: newPriority,
      ownerAgent: newOwner.trim(),
      notes: newNotes.trim(),
      actorId: 'botfather',
    })
    const id = String((res as any)?.task?.id || '')
    setNewTitle('')
    setNewOwner('')
    setNewPriority('medium')
    setNewNotes('')
    setShowQuickAdd(false)
    await refresh()
    if (id) setSelectedId(id)
  }

  async function saveMissionDraft() {
    if (!draft || !draft.title.trim()) return
    await updateTask(draft.id, {
      title: draft.title.trim(),
      ownerAgent: draft.ownerAgent.trim(),
      priority: draft.priority,
      description: draft.description.trim(),
      dueDate: draft.dueDate || null,
      approvalState: draft.approvalState,
      blockerText: draft.blockerText.trim(),
      flowStage: draft.flowStage.trim(),
      tags: draft.tagsInput.split(',').map((x) => x.trim()).filter(Boolean),
      notes: draft.notes,
      status: draft.status,
      column: draft.status,
    }, 'botfather')
    await refresh()
  }

  async function saveInlineCard(taskId: string, patch: Record<string, unknown>) {
    setInlineSavingId(taskId)
    try {
      await updateTask(taskId, patch, 'botfather')
      await refresh()
    } finally {
      setInlineSavingId(null)
    }
  }

  if (popoutTaskId) {
    return (
      <div className="mc-pane mc-mission-shell" style={{ maxWidth: 1100, margin: '0 auto' }}>
        <div className="mc-pane-header mc-mission-header">
          <div>
            <div className="mc-mission-title">Task Editor</div>
            <div className="mc-mission-subtitle">{popoutTaskId}</div>
            <div className="mc-subtle">Focused card editor. Main Mission board remains open in the background window.</div>
          </div>
          <div className="mc-actions">
            <button className="mc-btn" onClick={() => void refresh()}>Refresh</button>
            <button className="mc-btn mc-btn-primary-glow" onClick={() => window.close()}>Close Window</button>
          </div>
        </div>

        {err ? <div className="mc-error">{err}</div> : null}

        <div className="mc-detail">
          {!draft ? (
            <div className="mc-subtle">Loading selected task...</div>
          ) : (
            <div className="mc-inline-form" style={{ gridTemplateColumns: '1fr 1fr 130px 160px' }}>
              <input value={draft.title} onChange={(e) => setDraft((s) => (s ? { ...s, title: e.target.value } : s))} placeholder="Title" />
              <input list="mission-agent-options-2" value={draft.ownerAgent} onChange={(e) => setDraft((s) => (s ? { ...s, ownerAgent: e.target.value } : s))} placeholder="Owner agent" />
              <datalist id="mission-agent-options-2">
                {agentOptions.map((id) => <option key={id} value={id} />)}
              </datalist>
              <select value={draft.priority} onChange={(e) => setDraft((s) => (s ? { ...s, priority: e.target.value } : s))}>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
              <select value={draft.status} onChange={(e) => setDraft((s) => (s ? { ...s, status: e.target.value as LaneKey } : s))}>
                {LANES.map((lane) => <option key={lane} value={lane}>{lane}</option>)}
              </select>
              <input value={draft.description} onChange={(e) => setDraft((s) => (s ? { ...s, description: e.target.value } : s))} placeholder="Description" />
              <input type="date" value={draft.dueDate} onChange={(e) => setDraft((s) => (s ? { ...s, dueDate: e.target.value } : s))} />
              <select value={draft.approvalState} onChange={(e) => setDraft((s) => (s ? { ...s, approvalState: e.target.value } : s))}>
                <option value="pending">approval: pending</option>
                <option value="required">approval: required</option>
                <option value="approved">approval: approved</option>
                <option value="rejected">approval: rejected</option>
              </select>
              <input value={draft.flowStage} onChange={(e) => setDraft((s) => (s ? { ...s, flowStage: e.target.value } : s))} placeholder="Flow stage" />
              <input value={draft.blockerText} onChange={(e) => setDraft((s) => (s ? { ...s, blockerText: e.target.value } : s))} placeholder="Blocker text" style={{ gridColumn: '1 / -1' }} />
              <input value={draft.tagsInput} onChange={(e) => setDraft((s) => (s ? { ...s, tagsInput: e.target.value } : s))} placeholder="Tags (comma-separated)" style={{ gridColumn: '1 / -1' }} />
              <textarea className="mc-editor" style={{ gridColumn: '1 / -1', minHeight: 160 }} value={draft.notes} onChange={(e) => setDraft((s) => (s ? { ...s, notes: e.target.value } : s))} placeholder="Notes" />
              <div className="mc-actions" style={{ gridColumn: '1 / -1' }}>
                <button className="mc-btn mc-btn-primary-glow" onClick={() => void saveMissionDraft()}>Save</button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mc-pane mc-mission-shell">
      <div className="mc-pane-header mc-mission-header">
        <div>
          <div className="mc-mission-title">Mission Control</div>
          <div className="mc-mission-subtitle">BotFather Command Center</div>
          <div className="mc-subtle">Runtime command and execution lanes</div>
        </div>
        <div className="mc-actions">
          <button className="mc-btn" onClick={() => setShowQuickAdd((s) => !s)}>{showQuickAdd ? 'Close Add Task' : 'Add New Task'}</button>
          <button className="mc-btn mc-btn-outline" onClick={refresh}>Refresh</button>
          <button
            className="mc-btn mc-btn-primary-glow"
            onClick={async () => {
              await runHeartbeat()
              await refresh()
            }}
          >
            Run Heartbeat
          </button>
        </div>
      </div>

      {err ? <div className="mc-error">{err}</div> : null}

      <div className="mc-metric-grid">
        {cardData.map((card, idx) => (
          <article key={card.key} className={`mc-metric-card mc-mission-stat mc-mission-stat-${idx + 1}`}>
            <div className="mc-metric-top">
              <span className="mc-metric-icon">{card.icon}</span>
              <span className="mc-metric-delta">
                {toDelta(
                  Number(snapshot?.current?.[card.key] ?? 0),
                  snapshot?.previous ? Number((snapshot.previous as any)[card.key]) : null
                )}
              </span>
            </div>
            <div className="mc-metric-value">{card.value}</div>
            <div className="mc-metric-label">{card.label}</div>
          </article>
        ))}
      </div>

      <section className="mc-heartbeat-panel">
        <div className="mc-heartbeat-left">
          <div className="mc-wave">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="mc-heartbeat-meta">
            <div><strong>Last Run:</strong> {heartbeat?.lastRunAt || heartbeat?.at || 'No data yet'}</div>
            <div><strong>Duration:</strong> {heartbeat?.durationMs ? `${heartbeat.durationMs}ms` : '--'}</div>
            <div><strong>Status:</strong> <span className={`mc-badge ${statusClass}`}>{heartbeatStatus}</span></div>
          </div>
        </div>

        <div className="mc-heartbeat-right">
          <details open>
            <summary>Detections</summary>
            <pre className="mc-notes">{JSON.stringify(heartbeat?.detections || [], null, 2)}</pre>
          </details>
          <details>
            <summary>Actions taken</summary>
            <pre className="mc-notes">{JSON.stringify(heartbeat?.actions || [], null, 2)}</pre>
          </details>
          <details>
            <summary>Summary</summary>
            <pre className="mc-notes">{JSON.stringify({ runId: heartbeat?.runId, reason: heartbeat?.reason, result: heartbeat?.result }, null, 2)}</pre>
          </details>
          <button className="mc-btn" onClick={() => { window.location.hash = '/logs?event=heartbeat' }}>
            View Full Log
          </button>
        </div>
      </section>

      <section className="mc-block" style={{ margin: 12 }}>
        <div className="mc-pane-header" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <div>
            <div className="mc-h1">Mission Kanban</div>
            <div className="mc-subtle">Single source task board: drag lanes, add tasks, assign owners, and edit cards inline</div>
          </div>
        </div>

        {showQuickAdd ? (
          <div className="mc-inline-form" style={{ gridTemplateColumns: '2fr 1fr 130px auto', marginBottom: 10 }}>
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="New task title" />
            <input list="mission-agent-options" value={newOwner} onChange={(e) => setNewOwner(e.target.value)} placeholder="Owner agent" />
            <datalist id="mission-agent-options">
              {agentOptions.map((id) => <option key={id} value={id} />)}
            </datalist>
            <select value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
            <button className="mc-btn mc-btn-primary-glow" onClick={() => void addMissionTask()}>Create</button>
            <textarea className="mc-editor" style={{ gridColumn: '1 / -1', minHeight: 80 }} value={newNotes} onChange={(e) => setNewNotes(e.target.value)} placeholder="Optional context. PM will auto-flesh." />
          </div>
        ) : null}

        <div className="mc-board mc-mission-board">
          {LANES.map((lane) => (
            <div
              key={lane}
              className="mc-col mc-col-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={async (e) => {
                e.preventDefault()
                const taskId = e.dataTransfer.getData('text/task-id')
                if (!taskId) return
                await updateTask(taskId, { status: lane, column: lane }, 'botfather')
                await refresh()
                setDraggingId(null)
              }}
            >
              <div className="mc-col-title">
                <span>{lane}</span>
                <span className="mc-col-count">{displayGrouped[lane].length}</span>
              </div>
              <div className="mc-col-cards">
                {displayGrouped[lane].map((task) => (
                  <div
                    key={task.id}
                    className="mc-card mc-card-draggable"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/task-id', task.id)
                      setDraggingId(task.id)
                    }}
                    onDragEnd={() => setDraggingId(null)}
                    onClick={() => setSelectedId(task.id)}
                    onDoubleClick={() => {
                      const popupHash = `/#/mission?editTask=${encodeURIComponent(task.id)}`
                      window.open(
                        popupHash,
                        `consiglio-task-${task.id}`,
                        'popup=yes,width=1280,height=900,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
                      )
                    }}
                    style={draggingId === task.id ? { opacity: 0.55 } : undefined}
                  >
                    <div className="mc-card-title">{task.title || task.id}</div>
                    <div className="mc-card-meta">
                      <span className="mc-pill">{task.id}</span>
                      {task.priority ? <span className={`mc-pill mc-pill-priority-${String(task.priority).toLowerCase()}`}>{task.priority}</span> : null}
                      {task.ownerAgent ? <span className="mc-pill mc-pill-owner">{task.ownerAgent}</span> : null}
                      {task.approvalState ? <span className="mc-pill">approval:{task.approvalState}</span> : null}
                    </div>
                    {task.notes ? <div className="mc-subtle" style={{ marginTop: 6 }}>{String(task.notes).slice(0, 84)}</div> : null}
                    <div className="mc-actions" style={{ marginTop: 8 }}>
                      <button
                        className="mc-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          setExpandedCardId((x) => (x === task.id ? null : task.id))
                        }}
                      >
                        {expandedCardId === task.id ? 'Close Edit' : 'Quick Edit'}
                      </button>
                    </div>
                    {expandedCardId === task.id ? (
                      <div className="mc-inline-form" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 8 }}>
                        <input
                          list="mission-agent-options"
                          defaultValue={String(task.ownerAgent || '')}
                          placeholder="Owner agent"
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => void saveInlineCard(task.id, { ownerAgent: e.target.value.trim() })}
                        />
                        <select
                          defaultValue={normalizeLane(task)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => void saveInlineCard(task.id, { status: e.target.value, column: e.target.value })}
                        >
                          {LANES.map((x) => <option key={x} value={x}>{x}</option>)}
                        </select>
                        <select
                          defaultValue={String(task.priority || 'medium')}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => void saveInlineCard(task.id, { priority: e.target.value })}
                        >
                          <option value="low">low</option>
                          <option value="medium">medium</option>
                          <option value="high">high</option>
                        </select>
                        <select
                          defaultValue={String(task.approvalState || 'pending')}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => void saveInlineCard(task.id, { approvalState: e.target.value })}
                        >
                          <option value="pending">approval: pending</option>
                          <option value="required">approval: required</option>
                          <option value="approved">approval: approved</option>
                          <option value="rejected">approval: rejected</option>
                        </select>
                        <input
                          type="date"
                          defaultValue={String(task.dueDate || '')}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => void saveInlineCard(task.id, { dueDate: e.target.value || null })}
                        />
                        <input
                          defaultValue={String(task.flowStage || '')}
                          placeholder="Flow stage"
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => void saveInlineCard(task.id, { flowStage: e.target.value.trim() })}
                        />
                        <input
                          defaultValue={String(task.blockerText || '')}
                          placeholder="Blocker text"
                          style={{ gridColumn: '1 / -1' }}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => void saveInlineCard(task.id, { blockerText: e.target.value.trim() })}
                        />
                        <textarea
                          className="mc-editor"
                          style={{ gridColumn: '1 / -1', minHeight: 80 }}
                          defaultValue={String(task.notes || '')}
                          placeholder="Notes / updates"
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => void saveInlineCard(task.id, { notes: e.target.value })}
                        />
                        {inlineSavingId === task.id ? <div className="mc-subtle">Saving...</div> : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
