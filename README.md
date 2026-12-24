# AML alert review agent: the agent prepares the case, a person decides

**$81,000** arrives in a customer's account. The next day, $79,380 leaves. Is it a warning sign, or a family helping with a house deposit?

This Python portfolio project takes 34 alerts from made-up bank data and prepares a short case note for each one. A risk model puts the alerts in order. An agent chooses which records to open, looks for an ordinary explanation and writes the note. Python checks the facts in it. Then a person decides.

It follows on from [bank-transaction-monitoring](https://github.com/nahid-adnan/bank-transaction-monitoring), which finds the alerts with SQL. I completed anti-money laundering checks as a bank officer, and I wanted to show how AI could help with that work without making the decision.

All customers and transactions are fictional. The project contains no real bank data and no bank's internal rules. The synthetic data and implementation were prepared with AI assistance for this demonstration.

![Black and pink dashboard: one strand for each customer from alert to suggestion to decision, six months of money around a circle, a treemap of the largest alerts and one figure for each flagged customer](results/dashboard.png)

**[Download the interactive dashboard](https://raw.githubusercontent.com/nahid-adnan/aml-alert-review-agent/main/results/dashboard.html)** · [Agent](agent.py) · [Tools](tools.py) · [Fact checker](fact_check.py) · [Risk model](risk_model.py) · [Dashboard code](web/app.js) · [16 tests](test_project.py)

Save the dashboard as an HTML file and open it on your computer. If you see code, use **Code → Download ZIP** on GitHub, extract the archive and open `results/dashboard.html`. Answer the $81,000 question, watch the investigation, then select **Show the answer**. You can also change a customer's facts and watch the risk model react, plant an error in a case note, or press play to run through the six months.

> **The saved case notes come from practice mode, not from an AI model.** Fixed rules stand in for the model, so the project runs offline and costs nothing. Live mode runs the same steps with a Claude model and needs your own API key.

## Power BI version

The same cases in four interactive pages. On the first page, select one customer and it lights up in every chart. Move eight sliders and the risk model runs again in DAX. The charts use the free Deneb add-on, so open the file while online.

**[Download the Power BI file](power-bi/aml-alert-review-agent.pbix)**

![Power BI page in black and pink: 34 customers from alert to suggestion, six months of money around a clock, a bubble for each alert and the order chosen by the risk model](power-bi/preview.jpg)

## Findings

| Question | Result | What it means |
| --- | --- | --- |
| Can a model put the right cases first? | Of the first 10 customers opened, 7 needed a review when ordered by points and 10 when ordered by the model. This is the average of 20 datasets the model had not seen. | Large amounts are not always the ones to open first. The three largest alerts here are honest house deposits. |
| Is that perfect score real? | No. I hid one story at a time from training. The model then got 0 of 60 house deposits right, and 0 of 120 cases of money passed straight on. | It knows the stories it has seen. It can set the order of the work, but it should not decide the outcome. |
| Can the facts in a note be trusted? | I planted 306 errors in the notes, such as a wrong amount or another customer's transaction. The fact checker caught all 306 and accepted all 34 correct notes. | Code can check facts. Two other kinds of error still get through, so a person reads every note. |

## How a case works

1. **Read the alert.** The agent sees why the customer was flagged. It does not see the model score or the answer.
2. **Choose what to open.** It has six read-only tools: the alert, the profile, usual months, transactions, where the money went, and a comparison with similar customers. It can only open the customer it was given.
3. **Look for an ordinary reason.** The note must include an innocent explanation and at least one question to ask.
4. **Check the facts.** [Python compares](fact_check.py) every transaction ID, date, dollar amount and percentage with the records. It also rejects accusing words and attempts to close the case. Errors go back to the agent, which has two chances to fix them. After that, the case goes to a person without a note.
5. **Stop.** The agent suggests *Look closer*, *Ask for documents* or *Likely explained*. No tool lets it close a case, change data or contact anyone.

![One case: money in and out, the agent's five steps, the case note with checked evidence and the buttons for a person's decision](results/case_room.png)

## Testing the model on stories it has not seen

The model learned from 20 generated datasets and was tested on 20 others with 684 flagged customers. With every story in training, it got all 684 right. This table shows what happened when one story was hidden.

| Story hidden from training | Customers | Right |
| --- | ---: | ---: |
| Back from overseas (honest) | 40 | 0 |
| House deposit (honest) | 60 | 0 |
| Money passed straight on | 120 | 0 |
| Income far above profile | 80 | 18 |
| Quiet account wakes up | 80 | 52 |
| Split cash deposits | 160 | 156 |
| Redundancy or insurance payout (honest) | 80 | 80 |
| Slow split deposits | 40 | 40 |
| Sold a car for cash (honest) | 24 | 24 |

A random forest did better on some hidden stories and worse on others, with 1 of 60 house deposits right. I kept logistic regression because it can show what pushed each customer up or down the list. Customer type is left out, because being a student or a retiree is not a warning sign.

## Limits

- I planted the patterns, so these results show that the code works. They do not show how well it would find real crime.
- The practice rules were written with the planted patterns in mind. Their suggestions fit the answers, and that proves nothing about judgement.
- I tested the live connection against a local stand-in for the API. The repository does not include results from a live model yet.
- The fact checker missed all 68 planted errors of two other kinds: a made-up fact with no number in it, and a real amount given the wrong meaning.
- A real bank would also need privacy approval, access controls, a record of who decided what, and testing for unfair treatment before using anything like this.

## Run it yourself

Use Python 3.10+.

```sh
pip install -r requirements.txt
python run.py
python -m unittest -v
python agent.py C259
```

To use a real Claude model, set `ANTHROPIC_API_KEY` as an environment variable on your own computer. Never put the key in a file in this project. The API charges for use.

```sh
python agent.py C259 --live
python agent.py --all --live
python run.py
```

| File | What it holds |
| --- | --- |
| [Case notes](results/cases.json) | Every step, tool result and note for the 34 cases |
| [Ranking](results/ranking.csv) | One flagged customer, with points order, model order and the main reasons |
| [Reasons](results/reasons.csv) | One flagged customer, with how far each of the eight measures pushed the model score |
| [Ranking test](results/ranking_test.csv) | Points, logistic regression and random forest on 20 unseen datasets |
| [Hidden-story test](results/hidden_story_test.csv) | One story, with results when it was seen and hidden |
| [Planted errors](results/planted_errors.csv) | One kind of error, with how many were planted and caught, and one example |
| [Model](results/model.json) | The eight weights the model learned |
| [Answer key](data/answer_key.csv) | Used only for scoring, never by the agent |
