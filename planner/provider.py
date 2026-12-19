import httpx


class Unavailable(Exception):
    """An upstream dependency failed or returned incomplete data."""


CLIENT = httpx.Client(
    timeout=10,
    headers={
        "User-Agent": "Wayline/1.0 (github.com/iam-hassan/wayline)",
        "X-Client-Id": "github.com/iam-hassan/wayline",
    },
)


def fetch(service, url, params):
    try:
        response = CLIENT.get(url, params=params)
        if response.status_code == 429:
            raise Unavailable(f"{service} has reached its request limit. Try again later.")
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise Unavailable(
            f"{service} is unavailable for this request. Try again or adjust your trip."
        ) from exc
