param(
  [Parameter(Mandatory)][string]$Image,
  [Parameter(Mandatory)][string]$ExpectedImage,
  [string]$Project = 'hema-video-worker-20261105',
  [string]$Region = 'us-central1',
  [string]$Gcloud = 'gcloud'
)
$ErrorActionPreference = 'Stop'
if ($Image -notmatch '@sha256:[a-f0-9]{64}$') { throw 'Use an immutable candidate image digest.' }
$scope = @("--project=$Project", "--region=$Region")
$job = 'hema-worker'
function Read-Worker {
  $record = & $Gcloud run jobs describe $job @scope --format=json
  if ($LASTEXITCODE) { throw 'Cannot read current worker.' }
  return ($record | ConvertFrom-Json)
}
$current = Read-Worker
if ($current.spec.template.spec.template.spec.containers[0].image -ne $ExpectedImage) { throw 'Worker image changed.' }
$probe = 'hema-preflight-' + [guid]::NewGuid().ToString('N').Substring(0,12)
# Import the actual entry point without a submission or credentials. Reaching its
# explicit configuration guard proves that Node resolved all static imports.
$program = "import('./cloud-job.mjs').then(()=>process.exit(1)).catch(e=>{if(e.message!=='Cloud job configuration missing')throw e})"
try {
  & $Gcloud run jobs create $probe @scope "--image=$Image" --command=node "--args=^|^-e|$program" "--service-account=$($current.spec.template.spec.template.spec.serviceAccountName)" --max-retries=0 --tasks=1 --task-timeout=90s --quiet
  if ($LASTEXITCODE) { throw 'Could not create worker startup check.' }
  & $Gcloud run jobs execute $probe @scope --wait --quiet
  if ($LASTEXITCODE) { throw 'Candidate failed startup. Release stopped.' }
  $current = Read-Worker
  if ($current.spec.template.spec.template.spec.containers[0].image -ne $ExpectedImage) { throw 'Worker changed during startup check.' }
  & $Gcloud run jobs update $job @scope "--image=$Image" --quiet
  if ($LASTEXITCODE) { throw 'Release failed.' }
  $released = Read-Worker
  if ($released.spec.template.spec.template.spec.containers[0].image -ne $Image -or ($released.status.conditions | Where-Object type -eq Ready).status -ne 'True') { throw 'Release could not be verified.' }
} finally {
  & $Gcloud run jobs delete $probe @scope --quiet
}
