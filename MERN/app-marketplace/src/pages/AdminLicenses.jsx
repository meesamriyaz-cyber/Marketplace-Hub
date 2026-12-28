import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, KeyRound, RefreshCw, Search, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/services/api';

const STATUS_STYLES = {
  active: 'bg-[#a9d0b8]/15 text-[#a9d0b8]',
  trial: 'bg-[#e9c878]/15 text-[#e9c878]',
  expired: 'bg-[#ee9d83]/15 text-[#ee9d83]',
  revoked: 'bg-red-500/15 text-red-400',
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString('en-IN') : '—');

export default function AdminLicenses() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const { data: licenses = [], isLoading, error } = useQuery({
    queryKey: ['admin-licenses'],
    queryFn: api.admin.licenses,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => api.admin.updateLicense(id, payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin-licenses'] });
      const label = {
        revoke: 'License revoked',
        activate: 'License activated',
        extend_trial: 'Trial extended by 7 days',
        reset_device: 'Device binding cleared',
      }[variables.payload.action] || 'License updated';
      toast.success(label);
    },
    onError: (err) => toast.error(err.message || 'Could not update license.'),
  });

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      const haystack = `${item.user?.name || ''} ${item.user?.email || ''} ${item.product?.name || ''} ${item.product?.category || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [licenses, search, statusFilter]);

  const counts = useMemo(() => {
    return licenses.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {});
  }, [licenses]);

  const runAction = (license, payload, confirmMessage) => {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    updateMutation.mutate({ id: license._id, payload });
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <KeyRound className="size-5 text-[#e9c878]" />
          <div>
            <div className="eyebrow">Administration</div>
            <h1 className="display mt-1 text-4xl">Licenses & Trials</h1>
            <p className="mt-2 text-sm text-muted-foreground">Monitor active trials, paid licenses, and device bindings.</p>
          </div>
        </div>
        <div className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground">
          {visible.length} of {licenses.length} records
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        {[
          ['Active', counts.active || 0, 'text-[#a9d0b8]'],
          ['Trial', counts.trial || 0, 'text-[#e9c878]'],
          ['Expired', counts.expired || 0, 'text-[#ee9d83]'],
          ['Revoked', counts.revoked || 0, 'text-red-400'],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-2xl border border-border bg-surface px-4 py-3">
            <div className="text-xs uppercase tracking-[.1em] text-muted-foreground">{label}</div>
            <div className={`display mt-1 text-3xl ${color}`}>{value}</div>
          </div>
        ))}
      </div>

      {error && <div className="mt-6 rounded-2xl border border-[#ee9d83]/30 bg-[#ee9d83]/10 p-4 text-sm">{error.message}</div>}

      <div className="mt-6 grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search user, email, or application…"
            className="input-field w-full pl-10"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="trial">Trial</option>
          <option value="expired">Expired</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      <div className="mt-5 overflow-hidden rounded-3xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-[.1em] text-muted-foreground">
              <tr>
                <th className="px-5 py-4">Customer</th>
                <th className="px-5 py-4">Application</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4">Trial / Expiry</th>
                <th className="px-5 py-4">Device</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan="6" className="px-5 py-8 text-muted-foreground">Loading licenses…</td></tr>
              ) : visible.map((item) => (
                <tr key={item._id} className="border-b border-border last:border-0">
                  <td className="px-5 py-4">
                    <div className="font-medium">{item.user?.name || 'Unknown'}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{item.user?.email || '—'}</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="font-medium">{item.product?.name || 'Unknown'}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{item.product?.category || item.product?.platform || '—'}</div>
                  </td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-[.08em] ${STATUS_STYLES[item.status] || 'bg-white/10 text-muted-foreground'}`}>
                      {item.status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-xs text-muted-foreground">
                    {item.status === 'active'
                      ? `Activated ${formatDate(item.activatedAt)}`
                      : item.trial?.expiresAt
                        ? `Ends ${formatDate(item.trial.expiresAt)}`
                        : '—'}
                  </td>
                  <td className="px-5 py-4 text-xs text-muted-foreground">
                    {item.deviceBound ? `Bound ${formatDate(item.deviceActivatedAt)}` : 'Unbound'}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-wrap justify-end gap-2">
                      {item.status !== 'active' && (
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={updateMutation.isPending}
                          onClick={() => runAction(item, { action: 'extend_trial', days: 7 })}
                        >
                          <Clock3 className="size-3.5" /> +7d trial
                        </button>
                      )}
                      {item.deviceBound && (
                        <button
                          type="button"
                          className="btn-ghost"
                          disabled={updateMutation.isPending}
                          onClick={() => runAction(item, { action: 'reset_device' }, `Clear device binding and transfer cooldown for ${item.user?.email || 'this user'}?`)}
                        >
                          <RefreshCw className="size-3.5" /> Reset device
                        </button>
                      )}
                      {item.status !== 'active' && (
                        <button
                          type="button"
                          className="btn-ghost text-[#a9d0b8]"
                          disabled={updateMutation.isPending}
                          onClick={() => runAction(item, { action: 'activate' }, `Activate a full license for ${item.user?.email || 'this user'} (${item.product?.name || 'app'})?`)}
                        >
                          <CheckCircle2 className="size-3.5" /> Activate
                        </button>
                      )}
                      {item.status !== 'revoked' && (
                        <button
                          type="button"
                          className="btn-ghost text-[#ee9d83]"
                          disabled={updateMutation.isPending}
                          onClick={() => runAction(item, { action: 'revoke' }, `Revoke this license for ${item.user?.email || 'this user'}? This will immediately deactivate their device.`)}
                        >
                          <ShieldOff className="size-3.5" /> Revoke
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!isLoading && !visible.length && (
                <tr><td colSpan="6" className="px-5 py-10 text-center text-muted-foreground">No license records found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
