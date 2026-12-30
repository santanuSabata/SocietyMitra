import { useEffect, useState } from 'react';
import { MessageSquare, ThumbsUp, Plus } from 'lucide-react';
import { api, formatDateTime, getApiError } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';

interface Post {
  id: number;
  postType: string;
  title: string;
  content: string;
  likesCount: number;
  authorName: string;
  flatNumber: string | null;
  createdAt: string;
}

export function CommunityFeedPage() {
  const { notify } = useToast();
  const [posts, setPosts] = useState<Post[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ postType: 'discussion', title: '', content: '' });

  const load = async () => {
    try {
      const { data } = await api.get<{ posts: Post[] }>('/community/posts');
      setPosts(data.posts);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/community/posts', form);
      notify('Post shared with neighbours!');
      setOpen(false);
      setForm({ postType: 'discussion', title: '', content: '' });
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleLike = async (id: number) => {
    try {
      await api.post(`/community/posts/${id}/like`);
      load();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Community Feed & Lost/Found
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Connect with neighbours at Greenfield Heights CHS.
          </p>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          New Post
        </button>
      </div>

      <div className="space-y-4">
        {posts.map((p) => (
          <article
            key={p.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {p.authorName} {p.flatNumber ? `• ${p.flatNumber}` : ''}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 capitalize font-medium">
                {p.postType.replace('_', ' ')}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mt-2">{p.title}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {p.content}
            </p>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>{formatDateTime(p.createdAt)}</span>
              <button
                onClick={() => handleLike(p.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:hover:bg-emerald-950/40 font-semibold transition-colors"
              >
                <ThumbsUp className="w-3.5 h-3.5" /> Helpful ({p.likesCount})
              </button>
            </div>
          </article>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Share with Community">
        <form onSubmit={handleCreate} className="space-y-3">
          <select
            value={form.postType}
            onChange={(e) => setForm({ ...form, postType: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          >
            <option value="discussion">Discussion</option>
            <option value="lost_found">Lost & Found</option>
            <option value="recommendation">Recommendation</option>
            <option value="alert">Safety Alert</option>
          </select>
          <input
            required
            placeholder="Post title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Write your message..."
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <MessageSquare className="w-4 h-4" /> Publish Post
          </button>
        </form>
      </Modal>
    </div>
  );
}
