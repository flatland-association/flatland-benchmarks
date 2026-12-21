set -euxo

cd /usr/share/nginx/html/
FILE_NAME=`ls main*.js`
cp ${FILE_NAME} /tmp/${FILE_NAME}
sed -i 's|issuer:"https://keycloak.flatland.cloud/realms/flatland",|issuer:"http://localhost:8081/realms/flatland",|g' /tmp/${FILE_NAME}
# the production build calls the API at api-<page host> (environment.ts), which locally is neither resolvable nor the
# backend (port 80 is this nginx): call the backend's published port 8000 instead
sed -i 's|apiBase:`${location.protocol}//api-${location.hostname}`|apiBase:"http://localhost:8000"|g' /tmp/${FILE_NAME}
cat /tmp/${FILE_NAME} > ${FILE_NAME}
fgrep -o 'issuer:"http://localhost:8081/realms/flatland"' main*.js
fgrep -o 'apiBase:"http://localhost:8000"' main*.js
