"""Packs the recorded clips into the two files the game imports. Usage: python3 pack.py WORK_DIR"""
import base64, json, os, sys
m = json.load(open(sys.argv[1] + '/index.json')); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/assets/voice/')
data = [open(x['file'] + '.ogg', 'rb').read() for x in m]; b = base64.b64encode(b''.join(data)).decode(); [open(out + f'announcer.b64.{i}', 'w').write(b[i * 2100000:(i + 1) * 2100000] + '\n') for i in range((len(b) + 2099999) // 2100000)]; json.dump([[x['key'], len(d)] for x, d in zip(m, data)], open(out + 'announcer.json', 'w'), separators=(',', ':'))
print(len(m), 'clips', sum(map(len, data)) // 1024, 'KB')
