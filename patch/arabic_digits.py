# Copyright (c) 2026 OMEGA Song (أوميجا سونج). All rights reserved.
# This file is part of LampBook, proprietary software.
# Copying, modification or distribution without written permission is prohibited.
# See the LICENSE file in the repository root. Contact: omegasong9@gmail.com

# -*- coding: utf-8 -*-
"""أرقام عربية في كل نص عربي ظاهر: ٤٫٥ مش 4.5 — والفواصل ٫ و٬ مش نقطة وفاصلة لاتينية.
بيتحوّل النص العربي بس (جوه علامات تنصيص فيها حروف عربية) عشان منلمسش الـCSS ولا الـHTML.
"""
import re, sys, io

AR = re.compile(r'[\u0600-\u06FF]')
STR = re.compile(r"""(?P<q>['"])((?:(?!\1).){0,600}?)\1""", re.S)
AR_D = '٠١٢٣٤٥٦٧٨٩'


def conv(text):
    # فاصلة عشرية بين رقمين -> ٫
    text = re.sub(r'(?<=\d)\.(?=\d)', '\u066B', text)
    # فاصلة آلاف بين رقم و٣ أرقام -> ٬
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '\u066C', text)
    # باقي الأرقام
    return re.sub(r'[0-9]', lambda m: AR_D[int(m.group(0))], text)


def fix_file(path, only_arabic_strings=True):
    src = io.open(path, encoding='utf-8').read()
    n = [0]

    def sub(m):
        body = m.group(2)
        if not re.search(r'[0-9]', body):
            return m.group(0)
        if only_arabic_strings and not AR.search(body):
            return m.group(0)
        new = conv(body)
        if new != body:
            n[0] += 1
        return m.group(1) + new + m.group(1)

    out = STR.sub(sub, src)
    if out != src:
        io.open(path, 'w', encoding='utf-8').write(out)
    return n[0]


if __name__ == '__main__':
    total = 0
    for p in sys.argv[1:]:
        c = fix_file(p)
        print('%s: %d strings' % (p.split('/')[-1], c))
        total += c
    print('total', total)
