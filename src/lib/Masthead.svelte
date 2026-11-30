<script lang="ts">
  import Mark from "./Mark.svelte";
  let { back, backLabel = "Back" }: { back?: () => void; backLabel?: string } = $props();
</script>

<div class="masthead">
  <Mark />
  <span><b>Encedo HEM</b> Authenticator</span>
  {#if back}
    <!-- A chevron in a circle, so the product name keeps its one line; the
         label says where it goes to screen readers. -->
    <button class="back" onclick={back} aria-label={`Back to ${backLabel}`} title={backLabel}>
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 5.5 7 10l4.5 4.5" /></svg>
    </button>
  {/if}
</div>
