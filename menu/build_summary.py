#!/usr/bin/env python3
"""教科をえらぶ画面とおすすめスケジュールが使う summary.json を作る。

各ドリルの questions.json から、問題のID・形式・重要か一応かだけを抜き出す
（問題文や答えは入れない）。ドリルの問題を足したり消したりしたら、作り直すこと。

  python3 menu/build_summary.py            # LINE版（このリポジトリ）: menu/summary.json
  python3 menu/build_summary.py ROOT OUT id=dir id=dir ...   # 全教科まとめ版など
"""
import json
import os
import sys
from datetime import datetime, timezone, timedelta

# id（menu の SUBJECTS と同じ） = フォルダ
LINE_SUBJECTS = {
    'yakuri': '.', 'koshu': 'koshu', 'kiso': 'kiso', 'seijin': 'seijin', 'seiri': 'seiri',
    'kango-koshu': 'kango-koshu', 'byori': 'byori', 'eiyo': 'eiyo', 'fukushi': 'fukushi',
    'seika': 'seika', 'kaibou': 'kaibou', 'ronen': 'ronen', 'jisshu': 'jisshu', 'kenpo': 'kenpo',
}
TYPE = {'mcq': 'm', 'tf': 't', 'cloze': 'c', 'essay': 'e', 'sort': 's', 'order': 'o', 'recall': 'r', 'direct': 'd'}


def build(root, subjects):
    out = {}
    for sid, d in subjects.items():
        with open(os.path.join(root, d, 'questions.json'), encoding='utf-8') as f:
            qs = json.load(f)
        ids, t, k = [], [], []
        for q in qs:
            ids.append(str(q['id']))
            t.append(TYPE.get(q.get('t'), 'x'))
            k.append('i' if q.get('tier') in ('ichiou', 'sho', 'goku') else 'd')
        assert len(set(ids)) == len(ids), sid + ': IDが重複'
        out[sid] = {'ids': ids, 't': ''.join(t), 'k': ''.join(k)}
    jst = timezone(timedelta(hours=9))
    return {'built': datetime.now(jst).strftime('%Y-%m-%dT%H:%M'), 'subjects': out}


def main(argv):
    here = os.path.dirname(os.path.abspath(__file__))
    if len(argv) <= 1:
        root, outp, subjects = os.path.dirname(here), os.path.join(here, 'summary.json'), LINE_SUBJECTS
    else:
        root, outp = argv[1], argv[2]
        subjects = dict(a.split('=', 1) for a in argv[3:])
    data = build(root, subjects)
    with open(outp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(outp, {k: len(v['ids']) for k, v in data['subjects'].items()})


if __name__ == '__main__':
    main(sys.argv)
