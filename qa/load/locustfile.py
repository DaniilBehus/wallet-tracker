"""Run with node qa/load/run-locust.js against the owned loopback fixture."""
import os
from urllib.parse import urlsplit

from locust import HttpUser, between, task

TARGET = os.environ.get("WALLET_LOCUST_TARGET", "")
TOKEN = os.environ.get("WALLET_LOCUST_TOKEN", "")
target = urlsplit(TARGET)
if (target.scheme != "http" or target.hostname != "127.0.0.1" or not target.port
        or target.path or target.query or target.fragment or not TOKEN):
    raise RuntimeError("Run the managed Wallet Locust runner")


class WalletReader(HttpUser):
    host = TARGET
    wait_time = between(0.1, 0.3)

    def on_start(self):
        if self.host != TARGET:
            raise RuntimeError("Unexpected Wallet load target")
        self.client.trust_env = False
        self.client.headers["Authorization"] = "Bearer " + TOKEN

    @task(2)
    def summary(self):
        with self.client.get("/api/summary?history=1&forecast=1", name="history + forecast",
                             allow_redirects=False, catch_response=True) as response:
            if response.status_code != 200:
                response.failure("Summary HTTP error")
                return
            body = response.json()
            if body["total_cents"] != 100_000 or body["history"][-1]["total_cents"] != 100_000:
                response.failure("Summary cents do not reconcile")
            elif body["forecast"]["projected_cents"] != 50_000:
                response.failure("Forecast cents do not reconcile")

    @task
    def search(self):
        with self.client.get("/api/transactions?paging=cursor&q=sample", name="search expenses",
                             allow_redirects=False, catch_response=True) as response:
            if response.status_code != 200:
                response.failure("Search HTTP error")
                return
            body = response.json()
            if body["total"] != 1000 or len(body["items"]) != 50 or not body["next_cursor"]:
                response.failure("Unexpected search result")
