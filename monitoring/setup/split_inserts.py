"""Zabbix create.sql 의 '여러 줄짜리 큰 INSERT' 를 ROWS 줄씩 잘라요 (표준 입력 → 표준 출력).

왜?  Zabbix 8.0 의 기본 스키마 SQL 은 INSERT 문 하나에 값이 수천 줄씩 들어 있어요.
     postgres 가 그런 문장 하나를 처리하는 데 370MB 가까이 써서, 메모리 2GB 서버(postgres 상한 320MB)에서는 죽어요.
     500줄씩 나눠 넣으면 문장마다 수십 MB 로 끝나요. 같이 들어 있는 START TRANSACTION / COMMIT 도 빼요.

작은따옴표 개수로 '문자열 안인지'를 따라가서, 문자열 밖에서 '),' 로 끝나는 줄에서만 잘라요.
"""
import sys

ROWS = int(sys.argv[1]) if len(sys.argv) > 1 else 500


def main() -> None:
    out = sys.stdout
    header = None      # 'INSERT INTO t (...) VALUES'
    in_quote = False
    rows = 0
    for line in sys.stdin:
        s = line.rstrip("\n")
        if header is None:
            if s in ("START TRANSACTION;", "COMMIT;"):
                continue
            if s.startswith("INSERT INTO ") and " VALUES" in s:
                header = s[: s.index(" VALUES") + len(" VALUES")]
                in_quote = False
                rows = 0
                s_rest = s[len(header):]
                in_quote = (s_rest.count("'") % 2 == 1)
                if not in_quote and s.rstrip().endswith(";"):
                    header = None
                out.write(s + "\n")
                continue
            out.write(s + "\n")
            continue
        # INSERT 값 목록 안
        if s.count("'") % 2 == 1:
            in_quote = not in_quote
        t = s.rstrip()
        if not in_quote and t.endswith(");"):
            header = None
            out.write(s + "\n")
        elif not in_quote and t.endswith("),"):
            rows += 1
            if rows >= ROWS:
                out.write(t[:-1] + ";\n" + header + "\n")
                rows = 0
            else:
                out.write(s + "\n")
        else:
            out.write(s + "\n")


if __name__ == "__main__":
    main()
