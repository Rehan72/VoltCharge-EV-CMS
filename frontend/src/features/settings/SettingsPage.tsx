import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Shield, UserRoundCheck, UserRoundX } from 'lucide-react';
import { authService, operationsService } from '@/services/apiServices';
import { useAppDispatch, useAppSelector, useAuth } from '@/hooks/useAuth';
import { setCurrency, setTheme, setTimezone } from '@/store/uiSlice';
import { updateUserState } from '@/store/authSlice';
import { formatUtcDate } from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Primitives';
import { Modal } from '@/components/ui/Modal';
import { DataTable, type Column } from '@/components/tables/DataTable';

export function SettingsPage() {
  const { user, can } = useAuth();
  const dispatch = useAppDispatch();
  const theme = useAppSelector((s) => s.ui.theme);
  const timezone = useAppSelector((s) => s.ui.timezone);
  const currency = useAppSelector((s) => s.ui.currency);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'profile' | 'organization' | 'team' | 'rbac' | 'audit'>('profile');
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileTz, setProfileTz] = useState(timezone);

  const [userModal, setUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<{ id: string } | null>(null);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: 'Password@123',
    role: 'Support Agent',
  });

  const orgQuery = useQuery({
    queryKey: ['settings', 'organization'],
    queryFn: operationsService.getOrgSettings,
  });

  const usersQuery = useQuery({
    queryKey: ['settings', 'users'],
    queryFn: operationsService.listUsers,
    enabled: tab === 'team',
  });

  const rolesQuery = useQuery({
    queryKey: ['settings', 'roles'],
    queryFn: operationsService.listRoles,
    enabled: tab === 'rbac',
  });

  const auditQuery = useQuery({
    queryKey: ['settings', 'audit'],
    queryFn: () => operationsService.listAuditLogs({ limit: 30 }),
    enabled: tab === 'audit' && can('audit:view'),
  });

  const profileMutation = useMutation({
    mutationFn: (p: Record<string, unknown>) => authService.updateProfile(p),
    onSuccess: (res) => {
      dispatch(updateUserState(res.user));
      dispatch(setTimezone(profileTz));
    },
  });

  const orgMutation = useMutation({
    mutationFn: (p: Record<string, unknown>) => operationsService.updateOrgSettings(p),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings', 'organization'] }),
  });

  const createUserMutation = useMutation({
    mutationFn: (p: Record<string, unknown>) => operationsService.createUser(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'users'] });
      setUserModal(false);
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      operationsService.updateUser(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'users'] });
      setUserModal(false);
      setEditingUser(null);
    },
  });

  const updateUserStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Active' | 'Suspended' }) =>
      operationsService.updateUserStatus(id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings', 'users'] }),
  });

  const openCreateUser = () => {
    setEditingUser(null);
    setNewUser({ name: '', email: '', password: 'Password@123', role: 'Support Agent' });
    setUserModal(true);
  };

  const openEditUser = (u: any) => {
    setEditingUser({ id: u._id });
    setNewUser({ name: u.name, email: u.email, password: '', role: u.role });
    setUserModal(true);
  };

  const org = orgQuery.data;
  const auditCols: Column<any>[] = [
    {
      key: 'time',
      header: 'Timestamp (UTC → Local)',
      sortValue: (a) => a.createdAt ? new Date(a.createdAt) : null,
      render: (a) => <span className="text-xs">{formatUtcDate(a.createdAt, timezone, true)}</span>,
    },
    {
      key: 'actor',
      header: 'Actor',
      sortValue: (a) => a.actorName || '',
      render: (a) => (
        <div className="text-xs">
          <p className="font-medium">{a.actorName}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{a.actorRole}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      sortValue: (a) => a.action || '',
      render: (a) => <Badge variant="teal">{a.action}</Badge>,
    },
    {
      key: 'res',
      header: 'Resource',
      sortValue: (a) => a.resourceType || '',
      render: (a) => (
        <span className="font-mono text-xs">
          {a.resourceType} {a.resourceId ? `(${a.resourceId.slice(-6)})` : ''}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings, Team & RBAC"
        description="Configure general preferences, OCPP network settings, billing taxes, team access, and audit trails."
      />

      <div className="flex flex-wrap gap-1 w-fit rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        {[
          { id: 'profile', label: 'Profile & Theme' },
          { id: 'organization', label: 'General, OCPP & Billing' },
          { id: 'team', label: 'Team & Users' },
          { id: 'rbac', label: 'Roles & Permissions' },
          ...(can('audit:view') ? [{ id: 'audit', label: 'Audit Logs' }] : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === t.id
                ? 'bg-teal-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'profile' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Profile & Timezone Preferences</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                label="Display Name"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
              />
              <Select
                label="Display Timezone (UTC timestamps converted automatically)"
                value={profileTz}
                onChange={(e) => setProfileTz(e.target.value)}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST UTC+05:30)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST UTC+04:00)</option>
                <option value="Asia/Riyadh">Asia/Riyadh (AST UTC+03:00)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">America/New_York (EST)</option>
                <option value="Europe/London">Europe/London (GMT/BST)</option>
              </Select>
              <Button
                loading={profileMutation.isPending}
                onClick={() => profileMutation.mutate({ name: profileName, timezone: profileTz })}
              >
                Save Preferences
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Appearance & Currency</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Select
                label="Theme Mode"
                value={theme}
                onChange={(e) => dispatch(setTheme(e.target.value as any))}
              >
                <option value="light">Enterprise Light</option>
                <option value="dark">Enterprise Dark</option>
              </Select>
              <Select
                label="Display Currency"
                value={currency}
                onChange={(e) => dispatch(setCurrency(e.target.value as any))}
              >
                <option value="INR">INR (₹)</option>
                <option value="AED">AED</option>
                <option value="SAR">SAR</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
              </Select>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'organization' && org && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Network & OCPP Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p>
                <span className="text-[var(--text-muted)]">Tenant:</span>{' '}
                <strong>{org.name}</strong> ({org.code})
              </p>
              <p>
                <span className="text-[var(--text-muted)]">OCPP WS Endpoint:</span>{' '}
                <code className="font-mono">{org.ocppConfig?.endpointUrl}</code>
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Heartbeat / Meter Interval:</span>{' '}
                {org.ocppConfig?.heartbeatIntervalSec}s / {org.ocppConfig?.meterValueIntervalSec}s
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Sandbox Simulation Flag:</span>{' '}
                {org.ocppConfig?.simulationEnabled ? 'Enabled (Non-Hardware)' : 'Disabled'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Billing & Tax Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p>
                <span className="text-[var(--text-muted)]">Payment Gateway:</span>{' '}
                <strong>{org.billingConfig?.paymentGateway}</strong>
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Default GST / Tax:</span>{' '}
                {org.billingConfig?.gstRatePercent}%
              </p>
              <p>
                <span className="text-[var(--text-muted)]">Invoice Prefix:</span>{' '}
                <code className="font-mono">{org.billingConfig?.invoicePrefix}</code>
              </p>
              {can('settings:manage') && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    orgMutation.mutate({
                      billingConfig: {
                        ...org.billingConfig,
                        paymentGateway:
                          org.billingConfig?.paymentGateway === 'Razorpay' ? 'Stripe' : 'Razorpay',
                      },
                    })
                  }
                >
                  Toggle Gateway (Razorpay / Stripe)
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'team' && (
        <div className="space-y-4">
          {can('users:manage') && (
            <div className="flex justify-end">
              <Button onClick={openCreateUser}>
                <Plus className="h-4 w-4" /> Invite Team Member
              </Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(usersQuery.data || []).map((u: any) => (
              <Card key={u._id} className="p-4">
                <p className="text-sm font-semibold">{u.name}</p>
                <p className="text-xs text-[var(--text-muted)]">{u.email}</p>
                <div className="mt-2 flex items-center justify-between">
                  <Badge variant="teal">{u.role}</Badge>
                  <Badge variant="neutral">{u.status}</Badge>
                </div>
                {can('users:manage') && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => openEditUser(u)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={updateUserStatusMutation.isPending || u._id === user?.id}
                      onClick={() =>
                        updateUserStatusMutation.mutate({
                          id: u._id,
                          status: u.status === 'Suspended' ? 'Active' : 'Suspended',
                        })
                      }
                    >
                      {u.status === 'Suspended' ? (
                        <><UserRoundCheck className="h-3.5 w-3.5" /> Activate</>
                      ) : (
                        <><UserRoundX className="h-3.5 w-3.5" /> Suspend</>
                      )}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="grid gap-4 md:grid-cols-2">
          {Object.entries(rolesQuery.data?.defaultMatrix || {}).map(([roleName, perms]: any) => (
            <Card key={roleName}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-teal-600" />
                  <CardTitle>{roleName}</CardTitle>
                </div>
                <Badge variant="neutral">{perms.length} permissions</Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {perms.map((p: string) => (
                  <Badge key={p} variant="teal">
                    {p}
                  </Badge>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <DataTable columns={auditCols} data={auditQuery.data?.data || []} loading={auditQuery.isLoading} />
      )}

      <Modal
        open={userModal}
        onClose={() => {
          setUserModal(false);
          setEditingUser(null);
        }}
        title={editingUser ? 'Update Team User' : 'Create Team User'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editingUser) {
              const { password: _password, ...payload } = newUser;
              updateUserMutation.mutate({ id: editingUser.id, payload });
            } else {
              createUserMutation.mutate(newUser);
            }
          }}
          className="space-y-4"
        >
          <Input
            label="Full Name"
            required
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
          />
          <Input
            label="Email"
            type="email"
            required
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
          />
          <Select
            label="RBAC Role"
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
          >
            <option value="Admin">Admin</option>
            <option value="CPO">CPO</option>
            <option value="Fleet Manager">Fleet Manager</option>
            <option value="Site Manager">Site Manager</option>
            <option value="Support Agent">Support Agent</option>
            <option value="Driver">Driver</option>
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setUserModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createUserMutation.isPending || updateUserMutation.isPending}
            >
              {editingUser ? 'Save User' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
