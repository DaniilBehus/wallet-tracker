Feature: Wallet financial history

  Scenario: Retrying a partial refund preserves net spending
    Given a Wallet with a €100 purchase
    When I record a total refund of €30 and retry the same correction
    Then Wallet shows €70 of spending with the original purchase preserved

  Scenario: A new budget starts in the current month
    Given a Wallet without historical budgets
    When I set the current monthly income and a zero spending limit
    Then the current budget is recorded and earlier months stay unknown
