# Codebook v2.3 (draft): How immigrants to Canada use technology for mental-health support

Status: **draft for team review**, not piloted. It extends `ai_mh/CODEBOOK.md`, which is the
a-priori LLM extraction codebook. Codes are grounded in a read of 30 randomly sampled authors that
the v1 pipeline coded `yes`. Examples are paraphrased, never quoted.

**v2.1 change: humans label every item; the LLM pre-fills.**
- **Core fields (Part 1)** are coded by humans on every item. The LLM's answer is shown pre-ticked,
  and annotators confirm or correct it. About 10 fields, each list capped at about 10 options.
- **Extended fields (Part 2)** are also shown pre-filled on every item, in a collapsed panel.
  Annotators correct them when they are clearly wrong, but they don't need to check each one.
- The items are split into **10 parts** for assignment. An author's posts are never split across parts.

v2.3 merged related codes and added codes for the most common "other" answers from the first full
LLM run. The machine-readable version of every list is in `schema.py`. If a list here changes, change it
there too.

---

## 0. Research questions

| RQ | Question | Fields |
|---|---|---|
| RQ1 | Which technologies do immigrants use for mental-health needs, and how? | `tool_names`, `tool_category`, `use_mode` |
| RQ2 | What is happening in their lives when they turn to technology? | `emotional_state`, `situation`, `context_summary` |
| RQ3 | Why technology instead of, or alongside, human help? | `barriers`, `draws` |
| RQ4 | What makes them comfortable, and what makes them uneasy? | `draws`, `concerns` |
| RQ5 | How do they say it went? | `helpfulness`, `stopped` |
| RQ6 | Substitute, complement, or bridge to human care? | `role_vs_human_care` |
| RQ7 | Is the use tied to migration? | `migration_link` |

## 1. Unit of annotation

One **item = one author**. The item shows a **focal post**, the post the LLM cites as the
strongest evidence, plus **all** of the author's other keyword-matched posts as context. Annotators code what
the focal post and the context together support.

## 2. General rules

1. **Code only what the author states or clearly implies about themselves.** Don't infer from the
   subreddit alone. If something isn't stated, choose `none_stated` / `not_stated`.
2. **Own use only.** A recommendation, a friend's use, news, or an opinion about AI therapy does not
   count as use.
3. **Multi-select fields:** choose everything that applies. If nothing fits, use `other` and add a
   note; the notes feed codebook revision.
4. **Highlight evidence for three fields only:** `own_use`, `situation`, and `barriers`/`draws`.
   Everywhere else, the LLM's highlights are shown, and annotators fix them only if they're wrong.
5. **LLM suggestions are hints.** Confirm each one against the text.
6. **Sarcasm, jokes and hypotheticals** count as `own_use = no` with `stance = joke_or_hypothetical`.
7. **Crisis flag:** tick it if a post describes current suicidal intent or self-harm. It is for
   research coding only; the authors cannot be contacted.
8. **What counts as "technology" (v2.2).** Count general AI chatbots, AI companions, mental-health
   chatbots, AI journaling or coaching apps, online therapy platforms, public digital mental-health
   services, meditation or mindfulness apps, mood-tracking or journaling apps, peer-support apps
   (e.g. 7 Cups), and digital crisis lines. **Don't count** general social platforms (Reddit,
   Discord, Facebook groups), YouTube or ASMR videos, podcasts, or books, *unless* the author
   explicitly frames that specific thing as their mental-health support tool (e.g. "the Insight Timer
   community is my therapy"). Asking Reddit for advice in the post itself is never tool use.
9. **Code the moment of use (v2.2).** `emotional_state`, `situation`, `barriers` and `draws` describe
   the circumstances **when the author turns to the technology**. Take them from the post that
   describes the use, or from another post only when the author clearly connects it (same event,
   same named problem, or an explicit link). Life events in unrelated posts go in
   `context_summary`, not in these fields.

---

# Part 1: Core fields (human-coded)

### 1. `own_use`: own use of technology for a mental-health or emotional purpose *(single, required, highlight)*

| value | definition |
|---|---|
| `yes` | The author reports their own past or current use of a technology for emotional, psychological or mental-health purposes. |
| `considering` | The author is thinking about it or asking whether to try it. |
| `no` | Non-emotional use only (resume, taxes, translation, code), someone else's use, an opinion with no own use, a false keyword match, or a joke. |

If `own_use = no`, code `stance` and stop.

### 2. `stance`: what the post is doing *(single)*
`first_person_experience` · `recommending_to_others` · `asking_for_advice` ·
`debating_or_opinion` · `joke_or_hypothetical` · `reporting_others_use`

### 3. `use_mode`: how the technology is used *(multi)*

| code | includes |
|---|---|
| `emotional_support_venting` | unloading feelings, ranting, being comforted |
| `therapist_companion_roleplay` | treats the tool as a therapist, friend, partner, or named persona; roleplay and interactive stories for comfort |
| `reflection_journaling_tracking` | thinking through patterns, journaling, making sense of events; tracking mood, symptoms, or medication |
| `coping_skills_meditation_sleep` | breathing, meditation, grounding, CBT exercises; sleep stories or sleep music |
| `advice_information` | how to handle a conflict, a message, a decision, or a social situation; symptoms, medication, diagnoses |
| `crisis_moment` | used during a panic attack, spiral, or suicidal moment |
| `human_therapy_via_app` | sessions with a human through a platform (BetterHelp etc.) |
| `distraction_creative` | distraction, killing time, creative expression (e.g. a generated memorial image or a letter "from" a deceased parent) |
| `not_specified` | the author reports emotional use but doesn't say how |
| `other` | + note |

### 4. `emotional_state` *(multi)*
`anxiety_stress` · `low_mood_grief` · `loneliness_isolation` · `anger_frustration` ·
`shame_guilt_insecurity` · `hopelessness_suicidal` · `distress_unspecified` (suffering, spiralling,
"close to a breakdown", with no specific emotion named) · `other` · `none_stated`

### 5. `situation`: what is happening to them when they turn to the technology *(multi, highlight)*

Use rule 9: only stressors linked to the use, not every stressor in the author's other posts.

| code | includes |
|---|---|
| `relationships_family_friends` | partner, breakup, marriage, parents, in-laws, long-distance family, friendships, feeling unheard |
| `loss_bereavement` | death of someone close (including a pet) |
| `work_study_money` | job search, unemployment, workplace stress, exams and programs, financial strain, housing costs |
| `migration_settlement` | PR/visa/permit applications and status uncertainty; culture shock, new city, no friends, navigating systems |
| `health_condition` | physical illness, pregnancy, pain, an ongoing mental-health diagnosis, sleep problems, substance use or recovery |
| `trauma_discrimination` | past trauma resurfacing, racism, discrimination |
| `other` · `none_stated` | |

### 6. `barriers`: what pushes them away from human help *(multi, highlight)*

| code | includes |
|---|---|
| `cost_or_no_coverage` | can't afford therapy; no insurance; between jobs |
| `access_difficulty` | waitlists, no availability, schedule, time zones, distance or travel, too little energy to go out, not knowing how to find help in Canada |
| `language_cultural` | not comfortable expressing feelings in English/French; therapists don't understand their culture, religion, or migration |
| `stigma_or_fear_of_judgment` | family/community taboo, own shame, fear of being judged, topics too dark to tell anyone, fear that a counsellor will tell their family |
| `no_one_to_talk_to_or_burden` | doesn't want to burden people; support system exhausted; no network |
| `prior_bad_care_or_dismissed` | therapy stalled, poor fit, felt judged; dismissed by doctors or by people around them |
| `other` · `none_stated` | |

### 7. `draws`: what draws them to the technology and makes them comfortable *(multi, highlight)*

| code | includes |
|---|---|
| `available_convenient` | 24/7, instant reply, in the moment; remote, no commute, prefers text or voice |
| `free_or_cheap` | |
| `non_judgmental_private` | won't mock, judge, gossip, or react badly; nobody will know |
| `no_burden_own_pace` | can repeat or ramble without tiring anyone |
| `feels_understood_companionship` | empathy, validation, feeling heard; affection, company |
| `guidance_knowledge` | steps, exercises, frameworks, perspective, explanations; helps organize their thoughts |
| `customisable_personalised` | custom persona, remembers context, can be told how to respond |
| `app_features_content` | tracking, streaks, reminders, seeing patterns; calming voice, variety or quality of content |
| `recommended_by_someone` | therapist, doctor, or friend suggested it |
| `other` · `none_stated` | |

Language as a reason is coded on the barrier side (`language_cultural`), not here.

### 8. `concerns`: hesitations or discomfort *(multi)*

| code | includes |
|---|---|
| `privacy_data` | |
| `poor_or_unsafe_responses` | too agreeable, sycophantic, generic, repetitive; inaccurate, harmful, or unsafe advice |
| `feels_hollow_or_emotional_cost` | it's not a real human; attachment to the bot, feeling sad or embarrassed, judged for using it, getting in the way of life |
| `dependence` | relying on it too much |
| `model_changes_or_guardrails` | lost memory or history, updates that change the bot, restrictive guardrails, being redirected to a hotline, account removed |
| `cost_service_or_app_problems` | paywalls; poor service or untrustworthy platform; app usability (streak stress, ads, notifications, too many choices) |
| `ethical_environmental` | energy and water use, moral or spiritual worries |
| `other` · `none_stated` | |

### 9. Outcome *(two singles)*
- `helpfulness`: `helpful` · `mixed` · `not_helpful` · `harmful` · `not_stated`
- `stopped`: `yes` · `no` · `not_stated` (+ optional short reason)

### 10. Human care and migration *(two singles)*
- `role_vs_human_care`: `substitute` · `complement` · `bridge_to_care` · `stopgap` ·
  `after_human_failed` · `not_stated`
- `migration_link` (v2.2):
  - `explicit`: the author directly connects the use to migration or settlement (e.g. "since moving
    here I have no one, so I talk to ChatGPT").
  - `implicit`: migration or settlement context appears **in the same post as the use** (or in the
    thread of the same event) but the author doesn't spell out the connection.
    Migration context includes being far from family or home country, being new to a city or
    country, status or visa worries, and language or cultural adjustment. Example: "my relatives are
    on other continents and this app has been my lifesaver" in one post is `implicit` (or `explicit`
    if the author says the app helps *because* of the distance).
  - `no`: migration is mentioned only in other, unrelated posts, or not at all. All authors here are
    immigrants, so mentioning a move elsewhere is **not** enough for `implicit`.
  - Consistency: `migration_factors` is empty exactly when `migration_link = no`.

### Immigrant check *(single; 2025–26 cohort only, pre-filled)*
`is_immigrant_to_canada`: `yes` · `no` · `unclear`. Pre-2025 authors are already confirmed by the
main pipeline, so the field is hidden for them.

### Flags
`crisis` (tick box) · `confidence` (1–3) · `note` (free text)

---

# Part 2: Extended fields (LLM pre-filled, human-correctable, collapsed panel)

| field | values |
|---|---|
| `tool_names` | free text; normalised with `aggregate.py`'s `TOOL_MAP` |
| `tool_category` | `general_ai_chatbot` · `ai_companion` · `mh_ai_app` (Woebot, Wysa, AI journaling apps) · `online_therapy_telehealth` (BetterHelp, K Health, Wellness Together, MindBeacon) · `meditation_app` · `selfhelp_tracking_app` (Daylio, MindShift, sobriety apps) · `peer_or_crisis_support` (7 Cups, crisis text lines) · `other` |
| `context_summary` | ≤ 2 sentences: what is happening to them |
| `severity` | `everyday_stress` · `significant_distress` · `clinical_or_diagnosed` · `crisis` · `not_stated` |
| `frequency` | `one_off` · `occasional` · `regular` · `not_stated` |
| `paid` | `paid` · `free` · `not_stated` |
| `joint_use` | used together with a partner or family member: true/false |
| `social_scripting` | checks whether messages or interactions are appropriate: true/false |
| `benefits` | `emotional_relief` · `less_lonely` · `new_perspective` · `practical_solution` · `better_communication` · `coping_skill_learned` · `crisis_averted` · `motivated_to_seek_human_help` · `other` |
| `other_support` | `therapist` · `psychiatrist_or_doctor` · `partner` · `friends` · `family` · `community_or_religious` · `none` · `not_stated` |
| `migration_factors` | `distance_from_family` · `no_local_network` · `language` · `cultural_values_about_mh` · `status_uncertainty` · `credential_or_job_downgrade` · `system_unfamiliarity` · `time_zone` · `other` |

---

## Open questions for the team

1. Keep `considering` authors? Their barriers and hesitations are often the clearest.
