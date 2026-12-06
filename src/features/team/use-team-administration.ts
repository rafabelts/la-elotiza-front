"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addTeamMemberAction, listTeamAction, removeTeamMemberAction } from "./actions";
import type { AddTeamMemberInput, TeamMember } from "./types";

export const teamQueryKey = ["team"] as const;

async function loadMembers(): Promise<TeamMember[]> {
  const result = await listTeamAction();
  if (!result.ok) throw new Error(result.message);
  return result.members;
}

export function useTeamAdministration() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: teamQueryKey, queryFn: loadMembers, retry: false, staleTime: 0 });
  const add = useMutation({
    mutationFn: addTeamMemberAction,
    onSuccess(result) {
      if (result.ok) {
        queryClient.setQueryData(teamQueryKey, result.members);
        void queryClient.invalidateQueries({ queryKey: teamQueryKey });
      }
    },
  });
  const remove = useMutation({
    mutationFn: removeTeamMemberAction,
    onSuccess(result) {
      if (result.ok) {
        queryClient.setQueryData(teamQueryKey, result.members);
        void queryClient.invalidateQueries({ queryKey: teamQueryKey });
      }
    },
  });
  return {
    members: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refresh: query.refetch,
    addMember: (input: AddTeamMemberInput) => add.mutateAsync(input),
    removeMember: (id: string) => remove.mutateAsync(id),
    isAdding: add.isPending,
    isRemoving: remove.isPending,
    mutationError: add.error?.message ?? remove.error?.message ?? null,
  };
}
