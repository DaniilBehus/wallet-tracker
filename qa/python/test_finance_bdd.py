"""Executable finance rules against the managed Wallet API."""
from datetime import date

from pytest_bdd import given, scenarios, then, when
from conftest import auth

scenarios("features/finance.feature")


@given("a Wallet with a €100 purchase", target_fixture="purchase")
def purchase(api, make_user):
    user = make_user("refund")
    headers = auth(user)
    response = api.post("/api/transactions", headers=headers, json={
        "amount_cents": 10_000, "category_id": user["category_id"], "note": "Test purchase",
    })
    assert response.status_code == 201
    return headers, response.json()["id"]


@when("I record a total refund of €30 and retry the same correction")
def refund(api, purchase):
    headers, expense = purchase
    for _ in range(2):
        response = api.patch(f"/api/transactions/{expense}", headers=headers, json={
            "refunded_cents": 3000, "expected_refunded_cents": 0,
        })
        assert response.status_code == 200
        assert response.json()["refunded_cents"] == 3000
        assert response.json()["amount_cents"] == 10_000


@then("Wallet shows €70 of spending with the original purchase preserved")
def net_spending(api, purchase):
    headers, expense = purchase
    result = api.get("/api/summary?history=1&forecast=1", headers=headers)
    assert result.status_code == 200
    summary = result.json()
    assert summary["total_cents"] == 7000
    assert summary["by_category"][0]["total_cents"] == 7000
    assert summary["history"][-1]["total_cents"] == 7000
    assert summary["forecast"]["projected_cents"] == -7000
    listed = api.get("/api/transactions", headers=headers).json()["items"]
    assert [(row["id"], row["amount_cents"]) for row in listed] == [(expense, 10_000)]


@given("a Wallet without historical budgets", target_fixture="budget_user")
def budget_user(make_user):
    return auth(make_user("budget"))


@when("I set the current monthly income and a zero spending limit")
def set_budget(api, budget_user):
    response = api.patch("/api/settings", headers=budget_user, json={
        "monthly_income_cents": 120_000, "monthly_limit_cents": 0,
    })
    assert response.status_code == 200


@then("the current budget is recorded and earlier months stay unknown")
def budget_history(api, budget_user):
    month = date.today().strftime("%Y-%m")
    result = api.get("/api/summary?history=1", headers=budget_user)
    assert result.status_code == 200
    history = result.json()["history"]
    assert history[-1]["month"] == month
    assert history[-1]["budget"] == {
        "monthly_income_cents": 120_000, "monthly_limit_cents": 0,
    }
    assert all(period["budget"] is None for period in history[:-1])
