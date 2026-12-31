import { useEffect, useState } from 'react';
import { Vote, Plus, CheckCircle2 } from 'lucide-react';
import { api, getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { EmptyState } from '../../components/EmptyState';

interface Poll {
  id: number;
  question: string;
  description: string | null;
  isActive: boolean;
  totalVotes: number;
  myVote: number | null;
  options: { index: number; label: string; votes: number; percentage: number }[];
}

export function PollsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [polls, setPolls] = useState<Poll[]>([]);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [optionsText, setOptionsText] = useState('Yes, approve\nNo, reject\nDiscuss in AGM');

  const load = async () => {
    try {
      const { data } = await api.get<{ polls: Poll[] }>('/community/polls');
      setPolls(Array.isArray(data.polls) ? data.polls : []);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleVote = async (pollId: number, optionIndex: number) => {
    try {
      await api.post(`/community/polls/${pollId}/vote`, { optionIndex });
      notify('Your vote has been recorded!');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const options = optionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await api.post('/community/polls', { question, description, options });
      notify('Society poll created!');
      setOpen(false);
      setQuestion('');
      setDescription('');
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Society Polls & Voting</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Vote on society initiatives and view live results.
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Create Poll
          </button>
        )}
      </div>

      {polls.length === 0 ? (
        <EmptyState icon={Vote} title="No active polls" description="Society polls created by the RWA committee will show here." />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {polls.map((poll) => (
            <div
              key={poll.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col"
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{poll.question}</h3>
              {poll.description && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{poll.description}</p>
              )}

              <div className="mt-4 space-y-2.5 flex-1">
                {(Array.isArray(poll.options) ? poll.options : []).map((opt) => {
                  const selected = poll.myVote === opt.index;
                  return (
                    <button
                      key={opt.index}
                      onClick={() => handleVote(poll.id, opt.index)}
                      className={`w-full text-left rounded-xl border p-3 relative overflow-hidden transition-all ${
                        selected
                          ? 'border-emerald-500 ring-1 ring-emerald-500/40'
                          : 'border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-emerald-100/70 dark:bg-emerald-900/35 transition-all"
                        style={{ width: `${opt.percentage}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium flex items-center gap-1.5 text-slate-900 dark:text-white">
                          {selected && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                          {opt.label}
                        </span>
                        <span className="font-bold tabular-nums text-xs text-slate-700 dark:text-slate-200">
                          {opt.percentage}% ({opt.votes})
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                Total votes cast: <strong className="tabular-nums">{poll.totalVotes}</strong> • Click any option to cast/update your vote
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Create Society Poll">
        <form onSubmit={handleCreate} className="space-y-4">
          <input
            required
            placeholder="Poll question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <input
            placeholder="Short description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              Options (one per line, 2–6 options)
            </label>
            <textarea
              required
              rows={4}
              value={optionsText}
              onChange={(e) => setOptionsText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
          >
            Launch Poll
          </button>
        </form>
      </Modal>
    </div>
  );
}
