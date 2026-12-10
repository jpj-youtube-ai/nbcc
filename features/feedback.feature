Feature: The 2026 feedback survey
  People tell NBCC how this Christmas went at /feedback. An anonymous response is saved with nothing
  that could say who sent it; a newsletter sign up from the survey is kept apart from the answers.

  Scenario: an anonymous response is saved with no contact details, and the newsletter sign up is separate
    When somebody sends the survey anonymously, having typed their name, and ticks the newsletter box
    Then the survey answers 201
    And the response is saved as anonymous with no name, email or time
    And the newsletter address is on the newsletter list, signed up through the survey

  Scenario: a contactable referrer who wants to hear about HERE ALL YEAR is flagged for a follow up
    When a referrer happy to be contacted sends the survey asking to hear more about HERE ALL YEAR
    Then the survey answers 201
    And the response is saved with their name and flagged for a HERE ALL YEAR follow up

  Scenario: the database refuses an anonymous response that carries a name
    Then saving an anonymous response with a name is refused by the database

  Scenario: the survey page is served, kept out of search engines
    When somebody opens the survey page
    Then the survey answers 200
    And the survey page asks search engines not to list it
