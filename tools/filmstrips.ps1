param([string]$OutDir)
# One frame every 4 s from each promo film, tiled 6x6 with timestamps, for clip selection (read-only on sources).
$ff = "C:\Users\ABC\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin"
New-Item -ItemType Directory -Force $OutDir | Out-Null
$films = Get-ChildItem -LiteralPath "D:\All copied data\KP Arch-DAT 2\Video Footage\export" -Filter *.mp4
foreach ($f in $films) {
  $name = ($f.BaseName -replace '[^A-Za-z0-9]', '_')
  $dur = & "$ff\ffprobe.exe" -v error -show_entries format=duration -of csv=p=0 $f.FullName
  $info = & "$ff\ffprobe.exe" -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,codec_name -of csv=p=0 $f.FullName
  "{0}`t{1:N1}s`t{2}" -f $f.Name, [double]$dur, $info
  & "$ff\ffmpeg.exe" -v error -y -i $f.FullName -vf "fps=1/4,scale=320:-2,drawtext=fontfile='C\:/Windows/Fonts/arial.ttf':text='%{pts\:hms}':x=6:y=6:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=6x6" -frames:v 3 (Join-Path $OutDir "$name-%02d.jpg")
}
