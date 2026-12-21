import type {
  IncidentStatusCode,
  ServiceIncidentStatisticsItem,
  UserRole,
} from '@zglosto/contracts';
import { useForm } from '@tanstack/react-form';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, ListChecks, UserCog, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { assignableServices, getFallbackServiceLabel, isFallbackService } from '../config/services';
import { whiteLabelConfig } from '../config/white-label';
import { getCurrentLocale } from '../i18n';
import {
  useAdminIncidentServiceMutation,
  useAdminIncidentStatusMutation,
} from '../hooks/use-incident-mutations';
import { cn } from '@/lib/utils';
import {
  createRolePermissionFormSchema,
  type IncidentStatusFormValues,
  type RolePermissionFormValues,
} from '../forms/schemas';
import { submitClientForm } from '../forms/submit';
import {
  adminIncidentsQueryOptions,
  adminIncidentStatisticsQueryOptions,
  incidentCount,
  incidentQueryKeys,
} from '../queries/incidents';
import { updateUserPermissions } from '../services/api';
import type { Incident } from '../types/incident';
import { AdminIncidentDialog } from './AdminIncidentDialog';
import { FieldErrors } from './forms/field-errors';
import { fieldErrorProps } from '../forms/field-a11y';
import { IncidentPageControls, type IncidentPagination } from './IncidentPageControls';
import { IncidentCard, IncidentListMessage, IncidentSheet } from './IncidentCard';
import { IncidentStatusFilterBar } from './IncidentStatusFilterBar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

type AdminView = 'all' | 'unassigned' | 'permissions';
const ROLE_DEFAULT_VALUES: RolePermissionFormValues = {
  email: '',
  role: 'mieszkaniec',
  serviceKey: '',
};

interface AdminNavigationProps {
  view: AdminView;
  totalCount: number | undefined;
  unassignedCount: number | undefined;
  onViewChange: (view: AdminView) => void;
}

function AdminNavigation({
  view,
  totalCount,
  unassignedCount,
  onViewChange,
}: AdminNavigationProps) {
  const { t } = useTranslation();
  const entries = [
    { view: 'all' as const, label: t(($) => $.admin.all), count: totalCount, icon: ListChecks },
    {
      view: 'unassigned' as const,
      label: t(($) => $.admin.unassigned),
      count: unassignedCount,
      icon: Inbox,
    },
    {
      view: 'permissions' as const,
      label: t(($) => $.admin.permissions),
      count: undefined,
      icon: UserCog,
    },
  ];

  return (
    <nav
      aria-label={t(($) => $.admin.sections)}
      className="bg-rail text-rail-foreground lg:min-h-full lg:w-64 lg:shrink-0"
    >
      <div className="px-4 pt-5 pb-3 lg:px-5 lg:pt-8">
        <h1 className="text-2xl text-rail-foreground lg:text-[1.75rem]">
          {t(($) => $.admin.title)}
        </h1>
      </div>
      <ul className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:px-3 lg:pb-8">
        {entries.map(({ view: entryView, label, count, icon: Icon }) => {
          const isActive = entryView === view;
          return (
            <li key={entryView} className="shrink-0">
              <button
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onViewChange(entryView)}
                className={cn(
                  'flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-rail-foreground/40',
                  isActive
                    ? 'bg-rail-foreground/12 text-rail-foreground'
                    : 'text-rail-foreground/70 hover:bg-rail-foreground/6 hover:text-rail-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {count === undefined ? null : (
                  <span className="text-rail-foreground/70 tabular-nums">{count}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

interface IncidentListViewProps {
  title: string;
  description: string;
  incidents: Incident[];
  selectedIncident: Incident | null;
  showStatusFilters: boolean;
  statusFilter: 'ALL' | IncidentStatusCode;
  statistics: readonly ServiceIncidentStatisticsItem[] | undefined;
  pagination: IncidentPagination;
  onSelect: (incident: Incident | null) => void;
  onFilterChange: (filter: 'ALL' | IncidentStatusCode) => void;
  onUpdateService: (incidentId: string, service: string) => Promise<void>;
  onUpdate: (
    incident: Incident,
    values: IncidentStatusFormValues,
    resendAll: boolean,
  ) => Promise<void>;
}

function IncidentListView({
  title,
  description,
  incidents,
  selectedIncident,
  showStatusFilters,
  statusFilter,
  statistics,
  pagination,
  onSelect,
  onFilterChange,
  onUpdateService,
  onUpdate,
}: IncidentListViewProps) {
  const { t } = useTranslation();
  const total = incidentCount(statistics, statusFilter === 'ALL' ? undefined : statusFilter);
  const isEmpty = incidents.length === 0 && !pagination.isPending && !pagination.isLoadingError;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-6 lg:px-10 lg:py-12">
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <h2 className="text-foreground">
            {title}
            {total === undefined ? null : (
              <span className="ml-3 text-muted-foreground tabular-nums">{total}</span>
            )}
          </h2>
          <p className="mt-2 text-muted-foreground">{description}</p>
        </div>
        {showStatusFilters && (
          <IncidentStatusFilterBar
            value={statusFilter}
            statistics={statistics}
            onChange={onFilterChange}
          />
        )}
      </div>
      {isEmpty ? (
        <IncidentListMessage>
          <h3 className="mb-1 text-foreground">{t(($) => $.admin.emptyTitle)}</h3>
          <p className="text-muted-foreground">{t(($) => $.admin.emptyDescription)}</p>
        </IncidentListMessage>
      ) : incidents.length > 0 ? (
        <IncidentSheet>
          {incidents.map((incident) => (
            <IncidentCard
              key={incident.id}
              incident={incident}
              onClick={() => onSelect(incident)}
            />
          ))}
        </IncidentSheet>
      ) : null}
      <IncidentPageControls pagination={pagination} />
      <AdminIncidentDialog
        incident={selectedIncident}
        open={selectedIncident !== null}
        onOpenChange={(open) => {
          if (!open) onSelect(null);
        }}
        onUpdateService={onUpdateService}
        onUpdate={onUpdate}
      />
    </div>
  );
}

interface PermissionsAlert {
  type: 'success' | 'error';
  message: string;
}

function PermissionsView() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [alert, setAlert] = useState<PermissionsAlert | null>(null);
  const assignableServiceKeys = assignableServices.map((service) => service.key);
  const rolePermissionSchema = createRolePermissionFormSchema(assignableServiceKeys);
  const permissionsMutation = useMutation({
    mutationFn: ({
      userEmail,
      userRole,
      serviceKey,
    }: {
      userEmail: string;
      userRole: Exclude<UserRole, 'admin'>;
      serviceKey: string | null;
    }) => updateUserPermissions(userEmail, userRole, serviceKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentQueryKeys.private }),
  });
  const roleForm = useForm({
    defaultValues: ROLE_DEFAULT_VALUES,
    validators: {
      onSubmit: rolePermissionSchema,
    },
    onSubmit: async ({ value }) => {
      const permission = rolePermissionSchema.parse(value);
      try {
        await permissionsMutation.mutateAsync({
          userEmail: permission.email,
          userRole: permission.role,
          serviceKey: permission.role === 'sluzby' ? permission.serviceKey : null,
        });
        setAlert({ type: 'success', message: t(($) => $.admin.roleSaved) });
        roleForm.reset();
      } catch {
        setAlert({ type: 'error', message: t(($) => $.admin.roleSaveFailed) });
      }
    },
  });
  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(null), 10000);
    return () => clearTimeout(timer);
  }, [alert]);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-6 lg:px-10 lg:py-12">
      <div className="mb-6">
        <h2 className="text-foreground">{t(($) => $.admin.permissionsTitle)}</h2>
        <p className="mt-2 text-muted-foreground">{t(($) => $.admin.permissionsDescription)}</p>
      </div>
      {alert && (
        <output
          className={cn(
            'mb-6 flex items-start justify-between gap-4 rounded-lg px-4 py-3',
            alert.type === 'success'
              ? 'bg-success/10 text-success'
              : 'bg-destructive/10 text-destructive',
          )}
        >
          <p>{alert.message}</p>
          <button
            type="button"
            aria-label={t(($) => $.admin.dismiss)}
            className="cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => setAlert(null)}
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        </output>
      )}
      <div className="space-y-6">
        <form noValidate onSubmit={(event) => submitClientForm(event, roleForm.handleSubmit)}>
          <div className="space-y-5 rounded-sheet border border-border bg-card p-6">
            <roleForm.Field name="email">
              {(field) => (
                <div className="space-y-2">
                  <Label htmlFor="role-permissions-email">{t(($) => $.admin.userEmail)}</Label>
                  <Input
                    id="role-permissions-email"
                    name={field.name}
                    type="email"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                    {...fieldErrorProps('role-permissions-email', field.state.meta.errors)}
                    disabled={permissionsMutation.isPending}
                  />
                  <FieldErrors
                    id="role-permissions-email-errors"
                    errors={field.state.meta.errors}
                  />
                </div>
              )}
            </roleForm.Field>
            <roleForm.Field name="role">
              {(field) => (
                <fieldset>
                  <legend className="mb-2 text-sm font-medium text-foreground">
                    {t(($) => $.admin.role)}
                  </legend>
                  <div className="flex gap-3">
                    {(['mieszkaniec', 'sluzby'] as const).map((candidate) => (
                      <Button
                        key={candidate}
                        type="button"
                        variant="outline"
                        aria-pressed={field.state.value === candidate}
                        onClick={() => field.handleChange(candidate)}
                        disabled={permissionsMutation.isPending}
                      >
                        {candidate === 'mieszkaniec'
                          ? t(($) => $.admin.roleResident)
                          : t(($) => $.admin.roleService)}
                      </Button>
                    ))}
                  </div>
                </fieldset>
              )}
            </roleForm.Field>
            <roleForm.Subscribe selector={(state) => state.values.role === 'sluzby'}>
              {(isServiceRole) =>
                isServiceRole ? (
                  <roleForm.Field name="serviceKey">
                    {(field) => (
                      <div className="space-y-2">
                        <Label htmlFor="permissions-service">{t(($) => $.admin.serviceType)}</Label>
                        <select
                          id="permissions-service"
                          required
                          name={field.name}
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(event) => field.handleChange(event.target.value)}
                          {...fieldErrorProps('permissions-service', field.state.meta.errors)}
                          disabled={permissionsMutation.isPending}
                          className="h-10 w-full rounded-lg border border-input bg-input-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <option value="">{t(($) => $.admin.servicePlaceholder)}</option>
                          {assignableServices.map((configuredService) => (
                            <option key={configuredService.key} value={configuredService.key}>
                              {configuredService.label[getCurrentLocale()]}
                            </option>
                          ))}
                        </select>
                        <FieldErrors
                          id="permissions-service-errors"
                          errors={field.state.meta.errors}
                        />
                      </div>
                    )}
                  </roleForm.Field>
                ) : null
              }
            </roleForm.Subscribe>
            <roleForm.Subscribe
              selector={(state) => [state.canSubmit, state.isSubmitting] as const}
            >
              {([canSubmit, isSubmitting]) => (
                <Button
                  type="submit"
                  disabled={!canSubmit || isSubmitting || permissionsMutation.isPending}
                  size="lg"
                >
                  {t(($) => $.admin.saveRole)}
                </Button>
              )}
            </roleForm.Subscribe>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminPanel({ owner }: { owner: string }) {
  const { t } = useTranslation();
  const [view, setView] = useState<AdminView>('all');
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | IncidentStatusCode>('ALL');
  const statusMutation = useAdminIncidentStatusMutation();
  const serviceMutation = useAdminIncidentServiceMutation(owner);
  const { data: statistics } = useQuery(adminIncidentStatisticsQueryOptions(owner));
  const unassignedStatistics = statistics?.filter((row) => isFallbackService(row.typ_sluzby));
  const filters =
    view === 'unassigned'
      ? { serviceKey: whiteLabelConfig.routing.fallbackServiceKey }
      : statusFilter === 'ALL'
        ? {}
        : { status: statusFilter };
  const incidentsQuery = useInfiniteQuery({
    ...adminIncidentsQueryOptions(owner, filters),
    enabled: view === 'all' || view === 'unassigned',
  });
  const changeView = (nextView: AdminView) => {
    setView(nextView);
    setStatusFilter('ALL');
    setSelectedIncident(null);
  };
  const updateIncident = async (
    incident: Incident,
    values: IncidentStatusFormValues,
    resendAll: boolean,
  ) => {
    await statusMutation.mutateAsync({ incident, values, resendAll });
  };
  const updateService = async (incidentId: string, service: string) => {
    await serviceMutation.mutateAsync({ incidentId, service });
  };

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <AdminNavigation
        view={view}
        totalCount={incidentCount(statistics)}
        unassignedCount={incidentCount(unassignedStatistics)}
        onViewChange={changeView}
      />
      <main className="min-w-0 flex-1">
        {view === 'permissions' ? (
          <PermissionsView />
        ) : (
          <IncidentListView
            key={view}
            title={view === 'all' ? t(($) => $.admin.all) : t(($) => $.admin.unassignedTitle)}
            description={
              view === 'all'
                ? t(($) => $.admin.allDescription)
                : t(($) => $.admin.unassignedDescription, {
                    service: getFallbackServiceLabel(getCurrentLocale()),
                  })
            }
            incidents={incidentsQuery.data?.pages.flatMap((page) => page.items) ?? []}
            selectedIncident={selectedIncident}
            showStatusFilters={view === 'all'}
            statusFilter={statusFilter}
            pagination={incidentsQuery}
            statistics={view === 'all' ? statistics : unassignedStatistics}
            onSelect={setSelectedIncident}
            onFilterChange={setStatusFilter}
            onUpdateService={updateService}
            onUpdate={updateIncident}
          />
        )}
      </main>
    </div>
  );
}
