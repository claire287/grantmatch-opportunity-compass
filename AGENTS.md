<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- GrantMatch scoring and CSV logic stays in src/lib/grants.ts; existing saves, pipeline and watches remain browser-local to preserve prototype compatibility.
- Official funding uses a public read-only Cloud cache and fixed-source server helpers with a database lease; this avoids paid research APIs and duplicate refresh requests.
- Live records retain native currency and unknown values; never treat notice posting dates as forecast opening dates or convert currency without a supplied rate.
- Official source refresh is daily with on-open stale-cache reconciliation; dashboard checks read the cache and calendar exports are static, so alerts never imply background browser delivery.
