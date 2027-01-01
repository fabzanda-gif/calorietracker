from __future__ import annotations

from typing import Any


class RepositoryError(RuntimeError):
    """Raised when a repository operation fails."""


class BaseRepository:
    """
    Tiny Supabase repository base.

    The Supabase client is injected instead of imported globally. This is the
    key migration step: Streamlit can pass its existing `supabase` client today,
    while FastAPI can inject a request-scoped client tomorrow.
    """

    table_name: str = ""

    def __init__(self, supabase_client: Any):
        if supabase_client is None:
            raise ValueError("supabase_client is required")
        self.supabase = supabase_client
        # Repository objects are request-scoped in FastAPI.
        # Cache identical reads only for the lifetime of this instance,
        # avoiding repeated Supabase round-trips inside one API request.
        self._request_cache: dict[tuple, Any] = {}

    def _cached(
        self,
        key: tuple,
    ):
        return self._request_cache.get(key)

    def _store_cache(
        self,
        key: tuple,
        value,
    ):
        self._request_cache[key] = value
        return value

    @property
    def table(self):
        return self.supabase.table(self.table_name)

    def _data(self, response):
        return getattr(response, "data", None) or []

    def first_recorded_date(self, user_id: str) -> str | None:
        """A narrow indexed read; never load the records just to find a date."""
        try:
            rows = self._data(
                self.table.select("date").eq("user_id", user_id)
                .order("date", desc=False).limit(1).execute()
            )
            return str(rows[0]["date"]) if rows else None
        except Exception as exc:
            raise RepositoryError(f"Unable to find first {self.table_name} date: {exc}") from exc

    def progress_rows(self, user_id: str, start_date: Any, end_date: Any, columns: str) -> list[dict]:
        """Read only the fields needed by progress, beyond the REST row limit."""
        page_size = 500
        offset = 0
        result: list[dict] = []
        try:
            while True:
                rows = self._data(
                    self.table.select(columns)
                    .eq("user_id", user_id).gte("date", str(start_date)).lte("date", str(end_date))
                    .order("date", desc=False).order("id", desc=False)
                    .range(offset, offset + page_size - 1).execute()
                )
                result.extend(rows)
                if len(rows) < page_size:
                    return result
                offset += page_size
        except Exception as exc:
            raise RepositoryError(f"Unable to load progress rows from {self.table_name}: {exc}") from exc
