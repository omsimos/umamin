import { FlashList } from "@shopify/flash-list";
import type { NoteItem } from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { useCallback } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { ListFooter, useRefresh } from "@/components/inbox/list-parts";
import { CurrentNote } from "@/components/notes/current-note";
import { NoteCard } from "@/components/notes/note-card";
import { useCurrentNote, useNotes } from "@/components/notes/queries";
import {
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
} from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function NotesScreen() {
  const { colors } = useTheme();
  const notes = useNotes();
  const current = useCurrentNote();

  const { refetch: refetchNotes } = notes;
  const { refetch: refetchCurrent } = current;
  const { refreshing, onRefresh } = useRefresh(
    useCallback(
      () => Promise.all([refetchNotes(), refetchCurrent()]),
      [refetchNotes, refetchCurrent],
    ),
  );

  const loadMore = () => {
    if (
      notes.hasNextPage &&
      !notes.isFetchingNextPage &&
      !notes.isFetchNextPageError
    ) {
      void notes.fetchNextPage();
    }
  };

  const ownNoteId = current.data?.id ?? null;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton
              icon={{ ios: "square.and.pencil", android: "edit_square" }}
              accessibilityLabel="Write a note"
              color={colors.foreground}
              onPress={() => router.push("/compose-note")}
            />
          ),
        }}
      />
      <FlashList<NoteItem>
        data={notes.items}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => (
          <NoteCard note={item} ownNoteId={ownNoteId} />
        )}
        ItemSeparatorComponent={Gap}
        ListHeaderComponent={
          <View style={styles.header}>
            {current.isPending ? null : <CurrentNote note={current.data} />}
          </View>
        }
        ListEmptyComponent={
          notes.isPending ? (
            <LoadingState />
          ) : notes.isError ? (
            <ErrorState
              message="Couldn't load notes."
              onRetry={() => void notes.refetch()}
            />
          ) : (
            <EmptyState
              icon={{ ios: "note.text", android: "sticky_note_2" }}
              title="Nothing here yet"
              body="Say something into the void. It'll land right here."
            />
          )
        }
        ListFooterComponent={
          notes.items.length > 0 ? (
            <ListFooter
              loading={notes.isFetchingNextPage}
              failed={notes.isFetchNextPageError}
              onRetry={() => void notes.fetchNextPage()}
            />
          ) : null
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
          />
        }
      />
    </>
  );
}

function Gap() {
  return <View style={styles.gap} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, paddingTop: space.sm },
  header: { paddingBottom: space.xl },
  gap: { height: space.md },
});
