ffmpeg -i public/afterglow/reveal.mp4 -vf reverse -an -c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow -crf 20 -r 30 -g 30 -movflags +faststart public/afterglow/reveal-reverse.mp4
ffmpeg -sseof -0.04 -i public/afterglow/reveal.mp4 -update 1 -frames:v 1 -q:v 3 public/afterglow/reveal-end.jpg
