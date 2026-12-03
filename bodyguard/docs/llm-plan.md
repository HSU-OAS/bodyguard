# 로컬 LLM 설명 기능 계획 (2026-11-29 설계, 2026-12-01 구현)

> **구현 상태 (2026-12-01).** 결과 카드 "AI 요약"과 홈 "AI 코치"(`/coach-notes`)를 만들었다.
> 모델은 Gemma 4 E4B-it QAT(`gemma4:e4b-it-qat`), 팀 노트북 RTX 4060에서 Ollama 0.40.19(Vulkan)로 돌린다.
> API는 `POST /api/v1/explain/record/{id}`, `POST /api/v1/explain/recent`, 계정당 시간당 30회.
> 평가 결과와 고친 과정은 [`final/llm-evaluation.md`](final/llm-evaluation.md)에 있다.
> 아래 계획과 달라진 점: 세트 사이 안내는 만들지 않았다. 검사에 걸리면 한 번 다시 쓰게 한다.
> 숫자에 단위를 붙여 보내고 숫자·단위 짝까지 검사한다. 운영 사이트와 노트북은 Cloudflare Tunnel(3장 계획) 대신 Tailscale Funnel과 토큰 게이트(`POST /api/chat`만 통과)로 이었다(2026-12-01).

중간발표(19쪽)와 TRD(FR-21, IF-06, PG-30, SEC-08)에서 정한 원칙을 그대로 따른다.

- LLM은 **판정하지 않고 설명만** 한다. 판정·기록·추천은 지금처럼 규칙 엔진이 정한다.
- 입력은 **검증된 요약 숫자만** 쓴다. 영상, 관절 좌표, 이름, 이메일, 계정 ID는 넣지 않는다(ADR-0003, ADR-0013).
- **팀이 띄운 추론 서비스**를 FastAPI만 호출한다. 사용자 브라우저에서 모델을 돌리지 않고, 유료 클라우드 API도 쓰지 않는다.
- 늦거나 실패하면 **기본 문구**로 대신한다. 코칭과 기록은 LLM과 상관없이 계속된다. 생성한 문장은 DB에 저장하지 않는다.

## 1. 맡는 일 (세 가지, 모두 보조)

| 어디서 | 언제 | 무엇을 | LLM이 없을 때 |
|---|---|---|---|
| 코칭 결과 카드 | 동작을 끝낸 뒤 1번 | 이번 수행을 2~3문장으로 요약하고, 가장 자주 나온 교정 안내를 하나 짚는다 | 규칙으로 만든 고정 문장 ("왼쪽 5초 유지 완료, 오른쪽은 어깨가 자주 올라갔어요") |
| 코칭 세트 사이 | 한 세트가 끝날 때(선택) | 방금 세트에서 반복된 오류 하나만 짧게 알려 준다 | 기존 안내 문구 그대로 |
| 홈 메뉴 "AI 코치" | 사용자가 열 때 | 최근 14일 기록(날짜별 횟수·시간, 동작별 횟수)을 보고 꾸준함을 짧게 정리한다 | "최근 7일 3회, 3분 했어요" 같은 숫자 요약 |

"추천 이유"는 넣지 않는다. 추천 기능(AI 신체 분석)을 화면에서 뺐기 때문이다.

## 2. 모델 후보

| 후보 | 크기 | 라이선스 | 한국어 | 판단 |
|---|---|---|---|---|
| **Gemma 4 E4B-it** (Google) | 실효 4B | Apache-2.0 | Gemma 4 계열이 한국어 벤치마크(KBS)에서 상위 | **1순위.** 노트북에서도 돌고, 상업·공개 배포 제약이 없다 |
| Qwen3-8B (Alibaba) | 8B | Apache-2.0 | 소형 한국어 용도로 자주 추천 | 2순위. 문장 품질은 더 나을 수 있으나 무겁다 |
| Gemma 4 E2B-it | 실효 2B | Apache-2.0 | E4B보다 약함 | 느린 장비용 대안 |
| EXAONE·HyperCLOVA X SEED·Kanana (국내) | 다양 | 모델별로 다름(비상업 조건 있는 모델 있음) | 한국어 강점 | 라이선스를 모델 카드에서 확인한 뒤에만 고려 |

모델은 실제로 시험한 뒤 정한다. 기준은 TRD 5장의 "한국어 사실 일치, 메모리, 지연, 라이선스"다. 시험 방법은 6장에 있다.

## 3. 어떻게 돌리나

```
브라우저 ──▶ Vercel FastAPI ──HTTPS + 서비스 토큰──▶ Cloudflare Tunnel ──▶ 팀 노트북(RTX 4060)
                (입력 검사·응답 검사·기본 문구)                          Ollama + Gemma 4 E4B
                                                                     (127.0.0.1:11434만 열림)
```

- **실행기: Ollama.** OpenAI 호환 API(`/v1/chat/completions`)를 제공한다. `response_format`에 JSON 스키마를 주면 그 모양으로만 답하게 강제할 수 있다(v0.5 이상, 로컬 실행 기준).
- **실행 장비: 팀 노트북(NVIDIA RTX 4060, VRAM 8GB, Windows)**. Gemma 4 E4B 4비트(약 3~5GB)·Qwen3-8B 4비트(약 5GB)가 들어간다. Ollama가 Windows·NVIDIA GPU를 지원한다. Vercel 함수에서는 모델을 돌릴 수 없다.
- **연결: Cloudflare Tunnel.** 포트를 열지 않고 HTTPS 주소를 만든다. Ollama는 `127.0.0.1`에만 묶고, 앞에서 **서비스 토큰(Cloudflare Access) 또는 API 키 검사**를 통과한 요청만 받는다. 인증 없는 Ollama를 인터넷에 그대로 열지 않는다.
- **켜져 있을 때만 동작:** 팀 컴퓨터가 꺼져 있으면 FastAPI는 바로 기본 문구를 쓴다. 발표·평가 시간에는 컴퓨터를 켜 둔다.

## 4. FastAPI 쪽 구조 (IF-06)

- 설정(Vercel 환경 변수): `BODYGUARD_LLM_URL`, `BODYGUARD_LLM_TOKEN`(Secret), `BODYGUARD_LLM_MODEL`. 셋 중 하나라도 없으면 LLM을 부르지 않는다.
- 공개 API(로그인·CSRF 필요, 계정별 횟수 제한)
  - `POST /api/v1/explain/record/{record_id}`: 내 기록 하나의 요약. 서버가 DB의 내 기록 요약값으로 입력을 만든다. 브라우저가 보낸 숫자는 쓰지 않는다.
  - `POST /api/v1/explain/recent`: 최근 14일 요약(AI 코치)
- LLM 입력 예시(이것만 보낸다)

```json
{"purpose":"record-summary","motion":"목 옆으로 기울이기","sets":2,
 "steps":[{"label":"1세트 왼쪽","outcome":"completed","hold_s":5.0},
          {"label":"1세트 오른쪽","outcome":"partial","hold_s":2.1}],
 "frequent_cue":"어깨를 내려 주세요","allowed_motions":["목 옆으로 기울이기","어깨 으쓱하기"]}
```

- LLM 출력: `{"text": "..."}` 한 칸. 평문만 허용하고, 400자 이하로 제한한다(주의할 점을 넣기 전에는 300자).
- **주의할 점(2026-12-02 사용자 요청)**: 자주 나온 교정 안내와 큰 좌우 차이(5° 또는 10% 이상)에 맞춰 서버가 정해 둔 조언 문장(`CUE_TIPS`)을 최대 2개 `주의할 점`으로 넣는다. LLM은 그중 첫 번째를 뜻을 바꾸지 않고 권하기만 하며, 새 조언을 지어내지 않는다. 조언 문장에는 숫자와 금지어를 넣지 않는다(테스트로 확인). 같은 문장을 변화 보기와 결과 카드의 "이렇게 해 보세요"에도 쓴다.
- **조언 지어내기 막기(2026-12-02 발견)**: 조언 규칙을 `주의할 점`이 없는 기록에도 보내자 Gemma가 5번 중 5번 "주의할 점으로 … 해 보세요"를 지어냈다(숫자 검사는 통과). 그래서 조언 규칙은 `주의할 점`이 있을 때만 보내고, 없을 때는 "조언·권유·주의 문장을 쓰지 않는다"를 보낸다. 응답 검사도 `주의할 점`이 없는데 권유 표현(주의·보세요·하세요 등)이 있으면 거부하고, 한 번 다시 쓰게 한 뒤 기본 요약으로 대신한다. 수정 후 실제 Gemma 20회(주의할 점 있음 10, 없음 10) 모두 첫 답에서 통과했다.
- **응답 검사(거짓 설명 막기, 13주차 Hallucination 분석과 연결)**
  1. 입력에 없는 숫자가 나오면 버린다.
  2. 허용 목록 밖의 동작 이름이 나오면 버린다.
  3. 진단·질환·치료·통증 단정 같은 금지어가 있으면 버린다(ADR-0008).
  4. 8초 안에 답이 없으면 버린다. 늦게 온 답도 버린다.
  - 버리면 기본 문구를 보여 준다. 화면에는 "AI 요약" / "기본 요약"을 구분해 표시한다.
- 로그에는 요청 ID, 소요 시간, 통과 여부만 남긴다. 입력과 출력 문장은 남기지 않는다.

## 5. 화면

- 결과 카드: "기록 저장" 아래에 "AI 요약" 상자. 불러오는 중이면 "요약을 만드는 중", 실패하면 기본 요약을 보여 준다. 다시 만들기 버튼은 두지 않는다.
- 홈 "AI 코치": 준비 중 표시를 없애고 `/coach-notes` 화면을 연다. 14일 막대(변화 보기와 같은 데이터)와 AI 한마디를 보여 준다.

## 6. 검증

- 합성 요약 30개(동작 6 × 결과 5가지)로 모델 후보별 **검사 통과율, 지연(p50/p95), 메모리**를 잰다.
- 팀원 2명이 문장 30개를 읽고 "숫자 일치 / 자연스러움 / 금지 표현"을 표시한다.
- LLM을 끈 상태와 켠 상태에서 코칭 → 저장 → 기록 흐름이 똑같이 끝나는지 e2e로 확인한다.

## 7. 일정 (발표 12/08~12/12 기준, 약 3일)

1. Ollama + Gemma 4 E4B 설치, 합성 30개로 후보 비교 (0.5일)
2. FastAPI 연동, 응답 검사, 기본 문구, 시험 (1일)
3. 결과 카드 "AI 요약", AI 코치 화면 (1일)
4. Cloudflare Tunnel + 토큰 연결, 운영 확인, 문서 반영 (0.5일)

## 참고

- [Gemma 4 모델 카드 (E4B, Apache-2.0)](https://huggingface.co/google/gemma-4-E4B-it), [Google AI Edge — Gemma 4](https://developers.google.com/edge/litert-lm/models/gemma-4)
- [KBS: Korean Benchmark Suite](https://arxiv.org/html/2610.21227)
- [Open Source LLMs for Korean (SiliconFlow)](https://www.siliconflow.com/articles/best-open-source-llm-for-korean)
- [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [Ollama OpenAI compatibility](https://docs.ollama.com/API/openai-compatibility)
- [Cloudflare Tunnel 문서](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/index.md), [Ollama 공개 노출 위험 (Twingate)](https://www.twingate.com/blog/ollama-server-exposure)
