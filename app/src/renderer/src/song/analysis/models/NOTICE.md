# Third-party notice: trained chord model

`btc_large_voca.onnx` is the large-vocabulary chord recognition model from "A Bi-directional Transformer for Musical Chord Recognition"
(Jonggwon Park, Kyoyun Choi, Sungwook Jeon, Dongheon Kim and Jonghun Park, ISMIR 2019), source https://github.com/jayg996/BTC-ISMIR19
(checkpoint `test/btc_model_large_voca.pt` on `master`). Tone Studio's copy is the checkpoint's weights exported to ONNX unchanged
(30 Nov 2026, PyTorch 2.8.0, opset from ONNX 1.19.1); its outputs matched the PyTorch model to within 2e-5. SHA-256
`6c88fa9401942732c6ff0dd3c52729d6f0b0161182e2b6b9bf90d89bb92d8667`. The input feature statistics (mean −2.2279878897355596, standard
deviation 1.7191329394436938) come from the same checkpoint.

Licence of the source repository:

```
MIT License

Copyright (c) 2019 Jonggwon Park

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
