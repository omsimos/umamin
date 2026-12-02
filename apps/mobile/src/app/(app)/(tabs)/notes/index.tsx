import { FlashList } from "@shopify/flash-list";
import type { NoteItem } from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { useCallback } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { ListFooter } from "@/components/inbox/list-parts";
import { CurrentNote } from "@/components/notes/current-note";
import { NoteCard } from "@/components/notes/note-card";
import { useCurrentNote, useNotes } from "@/components/notes/queries";
import {
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function NotesScreen() {
  const { colors } = useTheme();
  const notes = useNotes();
  const current = useCurrentNote();

  const { refetch: refetchNotes } = notes;
  const { refetch: refetchCurrent } = current;
  const { refreshing, onRefresh } = usePullToRefresh(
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

  const own = current.data ?? null;
  const ownNoteId = own?.id ?? null;
  // The notes page is read through a shared cache for a few minutes, so a
  // refresh can bring back your note as it was before you edited it, even
  // with your name on a note you just made anonymous. Your current note is
  // read fresh, so it wins.
  const items = own
    ? notes.items.map((n) => (n.id === own.id ? { ...n, ...own } : n))
    : notes.items;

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
        data={items}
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
            <LoadingState skeleton="card" />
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
        // At the top, something new above comes into view instead of the list
        // holding on the row that was first, as the feed does.
        maintainVisibleContentPosition={{ autoscrollToTopThreshold: 80 }}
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
