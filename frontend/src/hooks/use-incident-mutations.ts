import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { IncidentPage } from '@zglosto/contracts';

import {
  incidentQueryKeys,
  invalidateIncidentQueries,
  invalidatePrivateIncidentQueries,
  updateIncidentCache,
} from '../queries/incidents';
import {
  attachResolvedImageService,
  createIncident,
  updateIncidentService,
  updateIncidentStatus,
  updateIncidentStatusService,
  updateIncidentVerification,
  updateIncidentVerificationService,
  stageResolvedImageService,
} from '../services/api';
import type { IncidentStatusFormValues, ServiceIncidentFormValues } from '../forms/schemas';
import type { Incident, ServiceIncident } from '../types/incident';

interface IncidentServiceMutation {
  incidentId: string;
  service: string;
}

export function useCreateIncidentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createIncident,
    onSuccess: () => invalidateIncidentQueries(queryClient),
  });
}

export async function saveServiceIncident(
  incident: ServiceIncident,
  { checked, adminStatus, resolvedImageFile }: ServiceIncidentFormValues,
): Promise<void> {
  const uploadId =
    resolvedImageFile === null
      ? null
      : await stageResolvedImageService(incident.id, resolvedImageFile);
  const revision =
    checked === incident.checked
      ? incident.revision
      : await updateIncidentVerificationService(incident.id, checked, incident.revision);
  if (adminStatus !== incident.adminStatus) {
    await updateIncidentStatusService(incident.id, adminStatus, revision);
  }
  if (uploadId !== null) {
    await attachResolvedImageService(incident.id, uploadId);
  }
}

export async function saveAdminIncidentStatus(
  incident: Incident,
  { checked, adminStatus }: IncidentStatusFormValues,
  resendAll = false,
): Promise<void> {
  if (resendAll || adminStatus !== incident.adminStatus) {
    await updateIncidentStatus(incident.id, adminStatus);
  }
  if (resendAll || checked !== incident.checked) {
    await updateIncidentVerification(incident.id, checked);
  }
}

export function useServiceIncidentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      incident,
      values,
    }: {
      incident: ServiceIncident;
      values: ServiceIncidentFormValues;
    }) => saveServiceIncident(incident, values),
    onSettled: (_data, _error, { incident, values }) =>
      incident.adminStatus === 'resolved' || values.adminStatus === 'resolved'
        ? invalidateIncidentQueries(queryClient)
        : invalidatePrivateIncidentQueries(queryClient),
  });
}

export function useAdminIncidentStatusMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      incident,
      values,
      resendAll,
    }: {
      incident: Incident;
      values: IncidentStatusFormValues;
      resendAll: boolean;
    }) => saveAdminIncidentStatus(incident, values, resendAll),
    onSettled: (_data, _error, { incident, values }) =>
      incident.adminStatus === 'resolved' || values.adminStatus === 'resolved'
        ? invalidateIncidentQueries(queryClient)
        : invalidatePrivateIncidentQueries(queryClient),
  });
}

function isIncidentResolvedInCache(
  queryClient: ReturnType<typeof useQueryClient>,
  owner: string,
  incidentId: string,
): boolean | null {
  const queries = queryClient.getQueriesData<InfiniteData<IncidentPage<Incident>>>({
    queryKey: incidentQueryKeys.admin(owner),
  });
  for (const [, data] of queries) {
    if (data === undefined) continue;
    for (const page of data.pages) {
      const match = page.items.find((incident) => incident.id === incidentId);
      if (match !== undefined) return match.adminStatus === 'resolved';
    }
  }
  return null;
}

export function useAdminIncidentServiceMutation(owner: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ incidentId, service }: IncidentServiceMutation) => {
      await updateIncidentService(incidentId, service);
      return { incidentId, service };
    },
    onSuccess: ({ incidentId, service }) => {
      updateIncidentCache(queryClient, incidentQueryKeys.admin(owner), incidentId, (incident) => ({
        ...incident,
        service,
      }));
    },
    onSettled: (_data, _error, { incidentId }) =>
      isIncidentResolvedInCache(queryClient, owner, incidentId) === false
        ? invalidatePrivateIncidentQueries(queryClient)
        : invalidateIncidentQueries(queryClient),
  });
}
