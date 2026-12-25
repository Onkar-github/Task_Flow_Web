import { useState } from 'react';
import { Button, Drawer, IconButton } from '@mui/material';
import { ArrowUpRight, Sparkles, X } from 'lucide';
import { api, human, type Task } from './api';
import { ErrorText } from './ui';

type TaskReference = Pick<Task, 'id' | 'taskKey' | 'title'>;
type BoardSummary = {
  provider: string;
  generatedAt: string;
  metrics: {
    summary: { completedTasks: number; totalTasks: number; openTasks: number };
    workflow: { TODO: number; IN_PROGRESS: number };
  };
  overview: string;
  risks: string[];
  riskTasks: (TaskReference & {
    priority: string;
    dueDate: string | null;
    overdue: boolean;
    unassigned: boolean;
  })[];
  nextActions: string[];
  dependencies: { task: TaskReference; prerequisite: TaskReference }[];
};

export function BoardSummaryButton({ path, onTask }: {
  path: string;
  onTask: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<BoardSummary>();
  const [busy, setBusy] = useState(false);
  const [openingTask, setOpeningTask] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setError('');
    try {
      setData(await api<BoardSummary>(path + '/ai/summary', 'POST', {}));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openTask(id: string) {
    setOpeningTask(true);
    setError('');
    try {
      await onTask(id);
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setOpeningTask(false);
    }
  }

  function taskLink(task: TaskReference) {
    const title = task.taskKey + ' · ' + task.title;
    return <button type="button" className="summary-task-link" disabled={openingTask}
      onClick={() => void openTask(task.id)}>
      {title} <ArrowUpRight size={14} aria-hidden />
    </button>;
  }

  const counts = data?.metrics.summary;
  const workflow = data?.metrics.workflow;

  return <>
    <Button size="small" variant="outlined" startIcon={<Sparkles size={16} />} aria-haspopup="dialog"
      onClick={() => {
        setOpen(true);
        if (!data && !busy) void generate();
      }}>
      AI Board Summary
    </Button>
    <Drawer anchor="right" open={open} onClose={() => setOpen(false)}
      slotProps={{ paper: { role: 'dialog', 'aria-labelledby': 'board-summary-heading', 'aria-modal': true } }}>
      <section className="drawer ai-summary">
        <header className="drawer-header">
          <h2 id="board-summary-heading">AI Board Summary</h2>
          <IconButton aria-label="Close board summary" onClick={() => setOpen(false)}><X size={20} /></IconButton>
        </header>
        <Button aria-busy={busy} disabled={busy} variant="outlined" size="small"
          startIcon={<Sparkles size={15} />} onClick={() => void generate()}>
          {busy ? 'Generating…' : data ? 'Regenerate summary' : 'Generate board summary'}
        </Button>
        <ErrorText error={error} />
        {busy && !data && <p role="status" className="muted">Analyzing tasks, risks, and dependencies…</p>}
        {data && counts && workflow && <div className="ai-results board-summary-results" aria-live="polite">
          <section>
            <h3>Progress</h3>
            <p><strong>{counts.completedTasks} of {counts.totalTasks} tasks complete</strong></p>
            <p>{counts.openTasks} open · {workflow.TODO} To Do · {workflow.IN_PROGRESS} In Progress</p>
            <p>{data.overview}</p>
            <small className="muted">Generated <time dateTime={data.generatedAt}>{new Date(data.generatedAt).toLocaleString()}</time></small>
            {data.provider === 'stub' && <p><small className="ai-badge">Offline sample suggestion</small></p>}
          </section>
          <section>
            <h3>Risks</h3>
            {data.risks.length > 0
              ? <ul>{data.risks.map((risk, index) => <li key={index}>{risk}</li>)}</ul>
              : <p>No overdue or unassigned open tasks or recent reopenings.</p>}
            {data.riskTasks.length > 0 && <ul className="summary-risk-list">
              {data.riskTasks.map(task => <li key={task.id}>
                {taskLink(task)}
                <div className="ai-meta">
                  <span className={'priority ' + task.priority.toLowerCase()}>{human(task.priority)}</span>
                  {task.overdue && task.dueDate && <small>Overdue · Due {new Date(task.dueDate).toLocaleDateString()}</small>}
                  {task.unassigned && <small>Unassigned</small>}
                </div>
              </li>)}
            </ul>}
          </section>
          {data.nextActions.length > 0 && <section>
            <h3>Next actions</h3>
            <ol>{data.nextActions.map((action, index) => <li key={index}>{action}</li>)}</ol>
          </section>}
          {data.dependencies.length > 0 && <section>
            <h3>Possible dependencies</h3>
            <p>AI suggestions based on task titles. Confirm with your team.</p>
            <ul>{data.dependencies.map(({ task, prerequisite }) => <li key={task.id + ':' + prerequisite.id}>
              {taskLink(task)} may depend on {taskLink(prerequisite)}
            </li>)}</ul>
          </section>}
        </div>}
      </section>
    </Drawer>
  </>;
}
