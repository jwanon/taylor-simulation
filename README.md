# Taylor Simulation · 테일러 급수 시뮬레이션

수학 기호 편집기와 간편 입력을 함께 제공하는 공개 테일러 다항식 탐구 도구.
서버나 API 키 없이 방문자의 브라우저에서 계산한다.

## 사용

- 분수·지수·루트·절댓값·로그·삼각함수 버튼으로 수식을 넣고 빈칸을 채운다.
- 간편 입력은 `2x`, `sin 2x`, `sin^2 x`, `x²`, `x**2`, `π`를 지원한다.
- `sin 2x`는 `sin(2*x)`, `sin x cos x`는 `sin(x)*cos(x)`로 읽는다.
- `log`와 `ln`은 자연로그. 밑 지정은 `log(x, 2)` 또는 `log_2(x)`.
- n제곱근은 `root(n, x)` 또는 수식 편집기의 n제곱근 템플릿.
- 변수는 `x` 하나. 적분·미분 명령, 행렬, 일반 자연어 질의는 지원하지 않는다.
- 전개점에는 `pi/4`, `1/2` 같은 상수식을 입력할 수 있다.
- 0~100차, 자동 재생, 자동/수동 y축, 절대오차 그래프, 계수 표, 수식 복사,
  PNG 저장, 설정을 포함한 공유 링크를 제공한다.

## 개발 및 배포

```sh
npm ci
npm test
npm run build
```

`dist/`를 정적 웹 호스팅에 배포한다. 모든 스크립트·스타일·폰트·Worker는
상대 경로를 사용하므로 GitHub Pages의 `/taylor-simulation/` 경로에서도 동작한다.
서버·ChatGPT 로그인·API 키가 필요하지 않다.

### GitHub Pages

1. GitHub에 공개 저장소 `taylor-simulation`을 만든다.
2. 이 프로젝트의 소스를 `main` 브랜치에 올린다. `.openai/`는 기존 호스팅 전용
   메타데이터이므로 GitHub로 내보낼 때는 제외한다.
3. 저장소 **Settings → Pages → Build and deployment → Source**에서
   **GitHub Actions**를 선택한다.
4. **Actions → Deploy Taylor Simulation to GitHub Pages → Run workflow**를 실행한다.
   이후 `main`에 push할 때마다 테스트·빌드·배포가 자동 실행된다.

GitHub Pages의 기본 주소는 `https://<GitHub 사용자명>.github.io/taylor-simulation/`이다.
배포 결과의 실제 주소는 Actions 실행의 `github-pages` 환경에서 확인한다.
이미 빌드된 파일을 직접 배포할 경우 `dist/`의 내용을 게시 루트에 놓는다.
`dist/.nojekyll`도 함께 포함한다.

공유 링크는 접속 중인 주소와 경로를 기준으로 생성하므로 GitHub Pages에서도
입력한 함수와 설정을 공유할 수 있다.

## 수학 및 계산

`src/engine.js`는 명시적인 파서와 절단 거듭제곱급수 연산을 구현한다.
각 중간값을 `[f(a), f'(a), f''(a)/2!, ...]` 배열로 표현하고,
곱셈·나눗셈·삼각함수·지수·로그의 계수 점화식을 사용한다.
고차 기호미분이나 보통의 미세 차분을 반복하지 않는 Taylor-mode 자동미분이다.
계수 계산은 Web Worker에서 수행하고 최근 8개 함수/전개점을 메모리에 캐시한다.
그래프는 호너법으로 계산한다.

연산은 JavaScript 배정밀도이다. 임의 정밀도나 정확한 유리수 계산을 보장하지 않으며,
고차·큰 상쇄·극점 근처에서는 수치오차가 커질 수 있다. 자동 y축과 불연속점 처리는
1601개 표본을 사용한 표시용 근사이다. 수렴반경을 자동으로 증명하지 않는다.
근방에서 유한한 실수 해석 함수가 되는 초등식에 초점을 맞췄고, `abs(x)`의 0,
로그·제곱근의 경계, 극점 등은 보수적으로 거부한다.

독립된 닫힌식으로 100차 계수 검산, 합성함수의 근방 수치 검산,
입력 문법과 정의역 검사를 `tests/engine.test.mjs`에서 수행한다.

## 파일

- `src/index.html`: 화면과 기호 막대
- `src/app.js`: 수식 편집기, 그래프, 공유·저장
- `src/engine.js`: 파서와 Taylor 계수 계산
- `src/worker.js`: 계산 작업
- `src/style.css`: 반응형 화면

## 외부 구성요소

MathLive 0.111.4 (MIT), https://mathlive.io/ 를 수식 편집과 수학 표시에 사용한다.
라이브러리, 폰트, 소리는 배포 파일에 포함되며 외부 CDN에 의존하지 않는다.
라이선스 원문은 배포 시 `dist/MATHLIVE-LICENSE.txt`로 포함한다.
Wolfram Alpha의 API나 서비스는 사용하지 않으며 그 서비스의 복제물이 아니다.
